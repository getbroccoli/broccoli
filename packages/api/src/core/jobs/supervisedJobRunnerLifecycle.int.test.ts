import pg from "pg";
import { TestClock } from "pg-boss";
import { vi } from "vitest";
import { ormOf, sql } from "@getbroccoli/sdk/db";

import {
  createLogger,
  EXAMPLE_JOB,
  expect,
  pauseJobWrite,
  queueExampleJob,
  test,
} from "#test/support";
import { acquireJobOwner } from "./jobOwner";
import { createSupervisedJobRunner } from "./supervisedJobRunner";

const now = "2030-07-08T12:00:00Z";

test.for(["startup", "drain"] as const)(
  "lets a fetched job commit its follow-up during %s while unrelated sends are closed",
  async (phase, { databaseUrl, orm, transact }) => {
    await queueExampleJob(orm, databaseUrl, new TestClock(now));
    const { runner, gate } = await runnerWithHeldFetch(
      databaseUrl,
      /set\s+state\s*=\s*'active'[\s\S]*where name = 'example\.ran\.failed'/i,
    );
    const entered = Promise.withResolvers<void>();
    const allowSend = Promise.withResolvers<void>();
    const written = Promise.withResolvers<unknown>();
    const followUp = sql`select data->>'id' as id from pgboss.job where name='example.ran' and data->>'id'='follow-up'`;
    const starting = runner
      .start([
        {
          "example.ran": {
            run: async ({ id }) => {
              if (id !== EXAMPLE_JOB.id) return;
              entered.resolve();
              await allowSend.promise;
              try {
                await transact(async (tx) => {
                  await runner.queue.send(tx, "example.ran", { id: "follow-up" });
                  expect((await orm.execute(followUp)).rows).toEqual([]);
                });
                written.resolve("committed");
              } catch (error) {
                written.resolve(error);
                throw error;
              }
            },
            onFailed: () => Promise.reject(new Error("Unexpected terminal failure")),
          },
        },
      ])
      .then(
        () => "ready",
        (error: unknown) => error,
      );
    try {
      await Promise.race([
        Promise.all([entered.promise, gate.reached]),
        starting.then(failedToHold),
      ]);
      const stopping = phase === "drain" ? runner.stop() : undefined;
      await expect(
        transact((tx) => runner.queue.send(tx, "example.ran", { id: "unrelated" })),
      ).rejects.toThrow();
      expect(runner.lost.aborted).toBe(false);
      allowSend.resolve();
      expect(await written.promise).toBe("committed");
      expect((await orm.execute(followUp)).rows).toEqual([{ id: "follow-up" }]);
      gate.release();
      if (stopping) {
        expect(await starting).toBeInstanceOf(Error);
        await stopping;
      } else {
        expect(await starting).toBe("ready");
      }
    } finally {
      allowSend.resolve();
      gate.release();
      await runner.stop();
    }
  },
);

test("stopping during the first worker fetch prevents further fetches and readiness", async ({
  databaseUrl,
  orm,
}) => {
  await queueExampleJob(orm, databaseUrl, new TestClock(now));
  const { runner, gate } = await runnerWithHeldFetch(databaseUrl, /set\s+state\s*=\s*'active'/i);
  const starting = runner
    .start([
      {
        "example.ran": {
          run: () => Promise.resolve(),
          onFailed: () => Promise.reject(new Error("Unexpected terminal failure")),
        },
      },
    ])
    .then(
      () => "ready",
      (error: unknown) => error,
    );
  try {
    await Promise.race([gate.reached, starting.then(failedToHold)]);
    const stopping = runner.stop();
    gate.release();
    await stopping;
    expect(gate.matches()).toBe(1);
    expect(await starting).toBeInstanceOf(Error);
    expect(() => runner.requireHealthy()).toThrow();
  } finally {
    gate.release();
    await runner.stop();
  }
});

test("stopping during a cron pass prevents due maintenance, flow and BAM polls", async ({
  databaseUrl,
}) => {
  const timers = new TestClock(now);
  // Advance JS timers without pushing clock updates onto the held PostgreSQL session.
  const clock = {
    now: timers.now.bind(timers),
    setInterval: timers.setInterval.bind(timers),
    clearInterval: timers.clearInterval.bind(timers),
    setTimeout: timers.setTimeout.bind(timers),
    clearTimeout: timers.clearTimeout.bind(timers),
  };
  using connects = vi.spyOn(pg.Client.prototype, "connect");
  const runner = await createSupervisedJobRunner(
    await acquireJobOwner(databaseUrl),
    createLogger("silent"),
    {
      clock,
      cronMonitorIntervalSeconds: 1,
    },
  );
  const [owner] = connects.mock.contexts;
  if (!(owner instanceof pg.Client)) throw new Error("Missing owner client");
  try {
    await runner.start([]);
    const cron = pauseJobWrite(owner, /update pgboss\.version\s+set cron_on/i);
    try {
      await timers.tick(1_000);
      await cron.reached;
      const stopping = runner.stop();
      await timers.tick(60_000);
      cron.release();
      await stopping;
      const driver: { query: (text: string, values?: unknown[]) => Promise<pg.QueryResult> } =
        owner;
      const statements = vi.mocked(driver.query).mock.calls.map(([text]) => text);
      expect(
        statements.filter((text) =>
          /select\s+q\.name,\s*q\.policy|set\s+(flow_on|bam_on)\s*=/i.test(text),
        ),
      ).toEqual([]);
    } finally {
      cron.release();
    }
  } finally {
    await runner.stop();
  }
});

test("rolls back a blocked pooled send and its caller's other write after observed writer loss", async ({
  databaseUrl,
  orm,
  transact,
}) => {
  await orm.execute(sql`create table producer_marker (name text primary key)`);
  const owner = await acquireJobOwner(databaseUrl);
  const runner = await createSupervisedJobRunner(owner, createLogger("silent"), {
    clock: new TestClock(now),
  });
  let sent: Promise<void> | undefined;
  try {
    await runner.start([
      {
        "example.ran": {
          run: () => Promise.resolve(),
          onFailed: () => Promise.resolve(),
        },
      },
    ]);
    await orm.transaction(async (lock) => {
      await lock.execute(sql`lock table pgboss.job in share mode`);
      const checkedOut = Promise.withResolvers<number>();
      sent = transact(async (tx) => {
        const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`
          insert into producer_marker values ('send') returning pg_backend_pid() as pid`);
        checkedOut.resolve(rows[0]!.pid);
        await runner.queue.send(tx, "example.ran", EXAMPLE_JOB);
      });
      const pid = await Promise.race([
        checkedOut.promise,
        sent.then(() => {
          throw new Error("Send finished before the marker insert");
        }),
      ]);
      await expect
        .poll(
          async () =>
            (
              await lock.execute(sql`
        select pid from pg_locks where pid=${pid} and locktype='relation' and mode='RowExclusiveLock'
          and relation in (select relid from pg_partition_tree('pgboss.job')) and not granted
          and pg_backend_pid()=any(pg_blocking_pids(pid))`)
            ).rows,
        )
        .toEqual([{ pid }]);
      const retired = await lock.execute(sql`
        select pg_terminate_backend(pid,5000) as retired from pg_locks
        where database=(select oid from pg_database where datname=current_database())
          and locktype='advisory' and classid=0x42524F and objid=0x4C4956 and objsubid=2 and granted`);
      expect(retired.rows).toEqual([{ retired: true }]);
      await expect.poll(() => runner.lost.aborted).toBe(true);
    });
    await expect(sent).rejects.toThrow(/owner session lost/i);
    expect((await orm.execute(sql`select * from producer_marker`)).rows).toEqual([]);
    expect(
      (await orm.execute(sql`select data from pgboss.job where name='example.ran'`)).rows,
    ).toEqual([]);
  } finally {
    await sent?.catch(() => {});
    await runner.stop();
  }
});

function failedToHold(result: unknown): never {
  throw new Error("Startup ended before the first fetch was held", { cause: result });
}

async function runnerWithHeldFetch(databaseUrl: string, fetch: RegExp) {
  using connects = vi.spyOn(pg.Client.prototype, "connect");
  const runner = await createSupervisedJobRunner(
    await acquireJobOwner(databaseUrl),
    createLogger("silent"),
    {
      clock: new TestClock(now),
    },
  );
  const [client] = connects.mock.contexts;
  if (!(client instanceof pg.Client)) throw new Error("Missing owner client");
  return { runner, gate: pauseJobWrite(client, fetch) };
}
