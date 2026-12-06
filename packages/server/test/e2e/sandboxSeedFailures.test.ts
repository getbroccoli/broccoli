import { randomUUID } from "node:crypto";
import { eq, sql } from "@broccoli/sdk/db";
import { createLiveSettingsExporter, prepareSandbox } from "@broccoli/api";
import { timeOffSandboxSeed } from "@broccoli/module-time-off";
import {
  createLogger,
  createProcessPrepareLauncher,
  createSandboxService,
  demoSandbox,
  expect,
  optionalModules,
  sandboxes,
  sandboxRows,
  sandboxPrepareCommand,
  sandboxTest,
  seedLiveSettings,
  tempSandboxFolder,
  test,
  testSandboxDatabases,
  SYSTEM,
} from "#test/support";

sandboxTest.for(["over eight MiB", "missing the assigned week"] as const)(
  "a live settings seed %s fails without hand-over and can be rebuilt",
  async (failure, { live, orm }) => {
    const read = createLiveSettingsExporter(orm, timeOffSandboxSeed);
    let incomplete = failure === "missing the assigned week";
    if (failure === "over eight MiB") {
      await orm.execute(sql`insert into terms(name)
        select 'Large fixture ' || n || repeat('x', 1024) from generate_series(1,8192) n`);
    }
    const service = createSandboxService({
      ...live.dependencies,
      exportLiveSettings: async () => {
        const seed = await read();
        return incomplete
          ? { ...seed, employees: { ...seed.employees, workingPatternVersions: [] } }
          : seed;
      },
      prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
    });
    const first = await service.start(live.agent, {
      ...demoSandbox,
      startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
    });
    const prepared = () =>
      orm
        .select({ at: sandboxes.preparedAt })
        .from(sandboxes)
        .where(eq(sandboxes.id, first.sandboxId));
    await service.prepareRun(SYSTEM, first.runId);
    expect((await service.read(live.agent, first.sandboxId)).run).toMatchObject({
      state: "FAILED",
    });
    expect(await prepared()).toEqual([{ at: null }]);
    expect(await live.control.claim(SYSTEM, "AGENT")).toBeNull();

    incomplete = false;
    if (failure === "over eight MiB")
      await orm.execute(sql`delete from terms where name like 'Large fixture %'`);
    const retry = await service.startStored(live.agent, first);
    await service.prepareRun(SYSTEM, retry.runId);
    expect(await prepared()).toEqual([{ at: expect.any(Date) as Date }]);
    expect((await live.control.claim(SYSTEM, "AGENT"))?.id).toBe(retry.runId);
  },
);

test("invalid assignments and allowance rules fail before destination migration", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  await seedLiveSettings(orm, seed);
  const valid = await createLiveSettingsExporter(orm, timeOffSandboxSeed)();
  const timeOff = valid.timeOff!;
  const weeks = valid.employees.workingPatternAssignments as { id: string }[];
  const assignments = timeOff.timeOffPolicyAssignments as {
    id: string;
    startDate: string;
    endDate: string | null;
  }[];
  const rules = timeOff.timeOffAllowanceRules as { id: string; kind: string }[];
  const yearly = rules.find((rule) => rule.kind === "yearly_entitlement")!;
  const extra = rules.find((rule) => rule.kind === "service_extra")!;
  expect(weeks.length).toBeGreaterThan(1);
  expect(assignments).toHaveLength(1);
  expect(rules).toHaveLength(2);
  expect(yearly.id).not.toBe(extra.id);

  const id = randomUUID();
  const databases = testSandboxDatabases(databaseUrl);
  await databases.create(id, "demo-password");
  const url = databases.roleUrl(id, "demo-password");
  const destination = {
    databaseUrl: url,
    dataDir: await tempSandboxFolder(),
    ownerUserId: "sample-owner",
    release: "1.0",
    modules: optionalModules({ timeOff: true }),
    logger: createLogger("silent"),
    timeOffSeed: timeOffSandboxSeed,
  };
  const duplicateWeek = weeks.map((row, i) => (i === 1 ? { ...row, id: weeks[0]!.id } : row));
  const [policy] = assignments;
  const duplicatePolicy = [
    { ...policy!, endDate: "2025-12-31" },
    { ...policy!, startDate: "2026-01-01" },
  ];
  for (const [reason, invalid] of [
    [
      "duplicate working week assignment ID",
      { ...valid, employees: { ...valid.employees, workingPatternAssignments: duplicateWeek } },
    ],
    [
      "duplicate terms policy assignment ID",
      { ...valid, timeOff: { ...timeOff, timeOffPolicyAssignments: duplicatePolicy } },
    ],
    [
      "duplicate allowance rule ID",
      {
        ...valid,
        timeOff: { ...timeOff, timeOffAllowanceRules: [yearly, { ...extra, id: yearly.id }] },
      },
    ],
    [
      "published allowance missing its yearly rule",
      { ...valid, timeOff: { ...timeOff, timeOffAllowanceRules: [extra] } },
    ],
  ] as const) {
    await expect(prepareSandbox({ ...destination, seed: invalid }), reason).rejects.toMatchObject({
      code: "INVALID_SEED",
    });
    expect(
      await sandboxRows(
        url,
        "select to_regclass('public.terms') as terms, to_regnamespace('pgboss') as queue",
      ),
      reason,
    ).toEqual([{ terms: null, queue: null }]);
  }
});

test("a settings read times out without closing the source pool", async ({ orm }) => {
  const limits: { name: string; milliseconds: number }[] = [];
  const read = createLiveSettingsExporter(orm, {
    ...timeOffSandboxSeed,
    async read(tx, readRows) {
      const result = await tx.execute<(typeof limits)[number]>(sql`
        select name, setting::int as milliseconds from pg_settings
        where name in ('statement_timeout', 'transaction_timeout') order by name
      `);
      limits.push(...result.rows);
      await tx.execute(sql`set local statement_timeout = '10ms'`);
      await tx.execute(sql`select pg_sleep(0.5)`);
      return timeOffSandboxSeed.read(tx, readRows);
    },
  });

  await expect(read()).rejects.toMatchObject({ code: "SEED_SOURCE_FAILED" });
  expect(limits.map(({ name }) => name)).toEqual(["statement_timeout", "transaction_timeout"]);
  expect(limits[0]!.milliseconds).toBeGreaterThan(0);
  expect(limits[1]!.milliseconds).toBe(0);
  expect((await orm.execute(sql`select 1 as alive`)).rows).toEqual([{ alive: 1 }]);
});
