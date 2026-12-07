import pg from "pg";
import { TestClock } from "pg-boss";
import { vi } from "vitest";
import { sql } from "@broccoli/sdk/db";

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
