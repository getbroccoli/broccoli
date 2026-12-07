import pg from "pg";
import { vi } from "vitest";
import { getConstructionPlans, PgBoss, TestClock } from "pg-boss";
import { sql, type Orm } from "@broccoli/sdk/db";
import type { JobHandlers } from "@broccoli/sdk/jobs";
import {
  createLogger,
  EXAMPLE_JOB,
  expect,
  jobAdmissionState,
  observeJobAdmissions,
  seedReleaseAttempt,
  test,
} from "#test/support";

import { createSupervisedJobRunner } from "./supervisedJobRunner";

const logger = createLogger("silent");
const annual = { cron: "0 0 1 1 *", timeZone: "UTC", payload: EXAMPLE_JOB };
const now = "2030-07-08T12:00:00Z";

test("finishes an empty first pass without advancing time or waiting for a job", async ({
  databaseUrl,
  orm,
}) => {
  const runner = await createSupervisedJobRunner(databaseUrl, logger, {
    clock: new TestClock(now),
  });
  try {
    await runner.start(handlers([], annual));
    expect((await orm.execute(sql`select cron, data from pgboss.schedule`)).rows).toEqual([
      { cron: annual.cron, data: EXAMPLE_JOB },
    ]);
    expect(
      (await orm.execute(sql`select name from pgboss.job where name='example.ran'`)).rows,
    ).toEqual([]);
    expect(
      (
        await orm.execute(sql`
      select cron_on is not null as cron, flow_on is not null as flow, bam_on is not null as bam
      from pgboss.version`)
      ).rows,
    ).toEqual([{ cron: true, flow: true, bam: true }]);
  } finally {
    await runner.stop();
  }
});

test("claims an existing job as owner and admits new sends only in their caller's transaction", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  await queueExampleJob(orm, databaseUrl);
  await observeJobAdmissions(orm);
  const ran: string[] = [];
  const runner = await createSupervisedJobRunner(databaseUrl, logger);
  try {
    await expect(
      transact((tx) => runner.queue.send(tx, "example.ran", { id: "early" })),
    ).rejects.toThrow();
    await runner.start(handlers(ran));
    await expect.poll(() => ran).toEqual([EXAMPLE_JOB.id]);
    const rollback = new Error("Roll back the caller");
    await expect(
      transact(async (tx) => {
        await runner.queue.send(tx, "example.ran", { id: "rolled-back" });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    await transact((tx) => runner.queue.send(tx, "example.ran", { id: "committed" }));
    const jobs = sql`select data->>'id' as id, state from pgboss.job where name='example.ran' order by id`;
    await expect
      .poll(async () => (await orm.execute(jobs)).rows, { timeout: 10_000 })
      .toEqual([
        { id: "committed", state: "completed" },
        { id: EXAMPLE_JOB.id, state: "completed" },
      ]);
    expect(ran).toEqual([EXAMPLE_JOB.id, "committed"]);
    const owners = await orm.execute(sql`
      select count(*) filter (where lane='worker')::int as claims,
        count(*) filter (where lane='settlement')::int as completions, bool_and(owns_lock) as owned
      from admissions where lane in ('worker', 'settlement') group by pid`);
    expect(owners.rows).toEqual([{ claims: 2, completions: 2, owned: true }]);
  } finally {
    await runner.stop();
  }
});

test("uses the lock holder for a due cron occurrence and the first maintenance, flow and BAM writes", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(sql.raw(getConstructionPlans()));
  await observeJobAdmissions(orm);
  const clock = new TestClock(now);
  const runner = await createSupervisedJobRunner(databaseUrl, logger, {
    clock,
    cronMonitorIntervalSeconds: 1,
  });
  try {
    await runner.start(handlers([], { ...annual, cron: "* * * * * *" }));
    const first = await orm.execute(sql`select distinct lane from admissions where owns_lock`);
    expect(first.rows.map((row) => row.lane)).toEqual(
      expect.arrayContaining(["cron", "maintenance", "flow", "bam"]),
    );
    await clock.tick(5_000);
    expect(
      (
        await orm.execute(
          sql`select distinct owns_lock from admissions where lane='scheduled send'`,
        )
      ).rows,
    ).toEqual([{ owns_lock: true }]);
    expect((await orm.execute(sql`select lane from admissions where not owns_lock`)).rows).toEqual(
      [],
    );
  } finally {
    await runner.stop();
  }
});

test("commits the exact release and its schedule together and preserves both on a fresh resume", async ({
  databaseUrl,
  orm,
}) => {
  const attempt = await seedReleaseAttempt(orm);
  const runner = await createSupervisedJobRunner(databaseUrl, logger);
  try {
    await runner.start(handlers([], annual), attempt);
  } finally {
    await runner.stop();
  }
  const state = sql`
    select b.phase, b.released_at is not null as released, b.xmin::text as release_version,
      b.xmin = s.xmin as same_transaction, s.cron, s.timezone, s.data
    from module_builds b cross join pgboss.schedule s
    where b.id=${attempt.approvedBuildId} and s.name='example.ran'`;
  const confirmed = (await orm.execute<{ release_version: string }>(state)).rows;
  expect(confirmed[0]?.release_version).toMatch(/^\d+$/);
  expect(confirmed).toMatchObject([
    {
      phase: "RELEASED",
      released: true,
      same_transaction: true,
      cron: annual.cron,
      timezone: "UTC",
      data: EXAMPLE_JOB,
    },
  ]);
  const resumed = await createSupervisedJobRunner(databaseUrl, logger);
  try {
    await resumed.start(handlers([], { ...annual, cron: "0 0 1 2 *" }), attempt);
    expect((await orm.execute(state)).rows).toEqual(confirmed);
  } finally {
    await resumed.stop();
  }
});

test.for(["missing", "different digest", "stale activation"] as const)(
  "keeps schedules closed for a %s release attempt",
  async (reason, { databaseUrl, orm }) => {
    const current = await seedReleaseAttempt(orm);
    const attempt =
      reason === "missing"
        ? undefined
        : reason === "different digest"
          ? { ...current, buildDigest: "sha256:" + "f".repeat(64) }
          : await seedReleaseAttempt(orm, current.activationOrder - 1n, "RELEASED");
    await orm.execute(sql.raw(getConstructionPlans()));
    const runner = await createSupervisedJobRunner(databaseUrl, logger);
    try {
      await expect(runner.start(handlers([], annual), attempt)).rejects.toThrow();
      expect(
        (
          await orm.execute(
            sql`select phase from module_builds where id=${current.approvedBuildId}`,
          )
        ).rows,
      ).toEqual([{ phase: "RELEASE_ACTIVATED" }]);
      expect((await orm.execute(sql`select name from pgboss.schedule`)).rows).toEqual([]);
    } finally {
      await runner.stop();
    }
  },
);

test.for([
  ["worker", /set\s+state\s*=\s*'active'[\s\S]*where name = 'example\.ran'/i],
  ["cron", /update pgboss\.version\s+set cron_on/i],
  ["maintenance", /update pgboss\.queue\s+set monitor_claim_on/i],
  ["flow", /update pgboss\.version\s+set flow_on/i],
  ["BAM", /update pgboss\.version\s+set bam_on/i],
] as const)(
  "refuses readiness when the owner disappears before the first %s write",
  async ([, statement], { orm, databaseUrl, transact }) => {
    await queueExampleJob(orm, databaseUrl, new TestClock(now));
    const attempt = await seedReleaseAttempt(orm);
    const successor = new pg.Client({ connectionString: databaseUrl });
    await successor.connect();
    try {
      using connects = vi.spyOn(pg.Client.prototype, "connect");
      const runner = await createSupervisedJobRunner(databaseUrl, logger, {
        clock: new TestClock(now),
        cronMonitorIntervalSeconds: 1,
      });
      const [client] = connects.mock.contexts;
      if (!(client instanceof pg.Client)) throw new Error("Missing owner client");
      const gate = pauseWrite(client, statement);
      const ran: string[] = [];
      const result = runner.start(handlers(ran, { ...annual, cron: "* * * * * *" }), attempt).then(
        () => "ready",
        (error: unknown) => error,
      );
      try {
        await Promise.race([
          gate.reached,
          result.then((value) => {
            throw new Error("Startup ended before the chosen write", { cause: value });
          }),
        ]);
        const state = await jobAdmissionState(orm);
        expect(state).toMatchObject({ phase: "RELEASED", schedules: 1 });
        await expect(
          transact((tx) => runner.queue.send(tx, "example.ran", { id: "before admission" })),
        ).rejects.toThrow();
        const calls = [...ran];
        // The old process cannot receive either ErrorResponse or EOF until the successor holds the lock.
        client.connection.stream.pause();
        const retired = await successor.query(`
        select pg_terminate_backend(pid, 5000) as retired from pg_locks
        where database=(select oid from pg_database where datname=current_database())
          and locktype='advisory' and granted and classid=0x42524F and objid=0x4C4956 and objsubid=2`);
        expect(retired.rows).toEqual([{ retired: true }]);
        expect(
          (await successor.query("select pg_try_advisory_lock(0x42524F, 0x4C4956) as acquired"))
            .rows,
        ).toEqual([{ acquired: true }]);
        expect(runner.lost.aborted).toBe(false);
        gate.release();
        expect(await result).toBeInstanceOf(Error);
        expect(runner.lost.aborted).toBe(true);
        await expect(
          transact((tx) => runner.queue.send(tx, "example.ran", EXAMPLE_JOB)),
        ).rejects.toThrow();
        await runner.stop();
        expect(await jobAdmissionState(orm)).toEqual(state);
        expect(ran).toEqual(calls);
      } finally {
        gate.release();
        client.connection.stream.resume();
        await runner.stop();
      }
    } finally {
      await successor.end();
    }
  },
);

function handlers(ran: string[], schedule?: typeof annual): JobHandlers[] {
  return [
    {
      "example.ran": {
        schedule,
        run: ({ id }) => {
          ran.push(id);
          return Promise.resolve();
        },
        onFailed: ({ id }) => {
          ran.push(`failed ${id}`);
          return Promise.resolve();
        },
      },
    },
  ];
}

async function queueExampleJob(orm: Orm, databaseUrl: string, clock?: TestClock) {
  await orm.execute(sql.raw(getConstructionPlans()));
  const producer = new PgBoss({
    connectionString: databaseUrl,
    migrate: false,
    clock,
    schedule: false,
    supervise: false,
  });
  try {
    await producer.start();
    await producer.createQueue("example.ran");
    await producer.send("example.ran", EXAMPLE_JOB);
  } finally {
    await producer.stop();
  }
}

function pauseWrite(client: pg.Client, statement: RegExp) {
  const reached = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  // The owner uses the driver's promise overload. All SQL still goes to its real backend.
  const driver: { query(text: string, values?: unknown[]): Promise<pg.QueryResult> } = client;
  const query = driver.query.bind(driver);
  vi.spyOn(driver, "query").mockImplementation(async (text, values) => {
    if (!statement.test(text)) return query(text, values);
    reached.resolve();
    await resume.promise;
    try {
      return query(text, values);
    } finally {
      client.connection.stream.resume();
    }
  });
  return { reached: reached.promise, release: resume.resolve };
}
