import { sql } from "@broccoli/sdk/db";
import { createLiveSettingsExporter } from "@broccoli/api";
import { timeOffSandboxSeed } from "@broccoli/module-time-off";
import {
  ADMIN,
  calendarDate,
  connectDatabase,
  createLogger,
  createProcessPrepareLauncher,
  createSandboxService,
  dedicatedSandboxService,
  demoPeople,
  demoSandbox,
  expect,
  OWNER,
  sandboxPrepareCommand,
  sandboxRows,
  sandboxTest,
  seedLiveSettings,
  storeSandboxExample,
  SYSTEM,
  test,
  timeOffService,
  workingPatternService,
  type SandboxLive,
} from "#test/support";

const startingData = "LIVE_SETTINGS_WITH_DEMO_PEOPLE" as const;
const tables = [
  "terms",
  "working_patterns",
  "working_pattern_versions",
  "working_pattern_assignments",
  "time_off_types",
  "time_off_policies",
  "time_off_policy_versions",
  "time_off_policy_assignments",
  "time_off_allowance_rules",
] as const;

sandboxTest(
  "copies only published terms settings and creates fresh sample people",
  async ({ live, seed, orm, databaseUrl }) => {
    const fixture = await seedLiveSettings(orm, seed);
    const own = await timeOffService(orm, { today: "2026-06-01" }).readPersonTimeOff(OWNER, {
      employeeIds: [fixture.primary.id],
    });
    expect(
      own.get(fixture.primary.id)?.find(({ timeOffType }) => timeOffType.id === fixture.typeId)
        ?.versions,
    ).toMatchObject([{ source: "their_own", version: { rules: [{ entitlementDays: 73.25 }] } }]);

    const source = await settingsTables(databaseUrl);
    const sourceIds = new Set(source.flatMap(({ rows }) => rows.map(({ id }) => id)));
    for (const id of fixture.excluded) expect(sourceIds.has(id)).toBe(true);
    expect(
      await sandboxRows(databaseUrl, "select id from files where id=$1", [fixture.fileId]),
    ).toHaveLength(1);
    expect(
      await sandboxRows(databaseUrl, "select id from time_off where employee_id=$1", [
        fixture.primary.id,
      ]),
    ).toHaveLength(1);

    const read = createLiveSettingsExporter(orm, timeOffSandboxSeed);
    const captured: Awaited<ReturnType<typeof read>>[] = [];
    const service = createSandboxService({
      ...live.dependencies,
      exportLiveSettings: async () => {
        const envelope = await read();
        captured.push(envelope);
        return envelope;
      },
      prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
    });
    const first = await service.start(live.agent, { ...demoSandbox, startingData });
    await service.prepareRun(SYSTEM, first.runId);
    expect(captured).toHaveLength(1);
    const envelope = captured[0]!;
    const serialized = JSON.stringify(envelope);
    for (const id of [...fixture.excluded, fixture.primary.id, fixture.other.id, fixture.fileId]) {
      expect(serialized).not.toContain(id);
    }
    expect(envelope.employees).toMatchObject({
      terms: expect.arrayContaining([
        { id: fixture.termsId, name: "North Demo Terms", key: "default_terms" },
        { id: fixture.unusedTerms, name: "Unused terms", key: null },
      ]) as unknown,
    });
    expect(envelope.timeOff).toMatchObject({
      timeOffAllowanceRules: expect.arrayContaining([
        expect.objectContaining({ entitlementDays: "24.5" }),
      ]) as unknown,
    });
    const url = await claimedDatabase(live, first.runId);
    expect(await settingsTables(url)).toEqual(
      source.map(({ table, rows }) => ({
        table,
        rows: rows.filter(({ id }) => !fixture.excluded.includes(id)),
      })),
    );
    expect(await settingsTables(databaseUrl)).toEqual(source);

    const sandbox = connectDatabase(url, createLogger("silent"));
    try {
      const readPolicies = (db: typeof orm) =>
        timeOffService(db, { today: "2026-06-01" }).readTermsTimeOff(ADMIN, [
          fixture.termsId,
          fixture.unusedTerms,
        ]);
      expect(await readPolicies(sandbox.orm)).toEqual(await readPolicies(orm));
      const [sample] = await sandboxRows<{ id: string }>(
        url,
        "select id from employees where user_id=$1",
        [live.owner.user!.userId],
      );
      const readWeeks = async (db: typeof orm, id: string) =>
        (
          await workingPatternService(db).readWorkingWeeks(OWNER, {
            employeeIds: [id],
            from: calendarDate("2026-06-01"),
            until: calendarDate("2027-01-31"),
          })
        ).get(id);
      const weeks = await readWeeks(orm, fixture.other.id);
      expect(weeks).toMatchObject([
        { minutes: [351, 372, 393, 414, 435, 56, 17], bankHolidayCalendar: "scotland" },
        { minutes: [120, 0, 240, 0, 300, 0, 0], bankHolidayCalendar: "northern_ireland" },
      ]);
      expect(await readWeeks(sandbox.orm, sample!.id)).toEqual(weeks);
    } finally {
      await sandbox.close();
    }

    const people = await sandboxRows<{
      id: string;
      email: string;
      manager: string | null;
      user_id: string;
      user_email: string;
      terms_id: string;
      is_demo: boolean;
    }>(
      url,
      `select e.id, e.email, e.is_demo, m.email as manager, u.id as user_id, u.email as user_email, t.terms_id
      from employees e left join employments job on job.employee_id=e.id and job.end_date is null
      left join employees m on m.id=job.direct_manager_id left join "user" u on u.id=e.user_id
      left join employee_terms t on t.employee_id=e.id and t.end_date is null`,
    );
    expect(people.map(({ email, manager }) => ({ email, manager })).sort(byEmail)).toEqual(
      demoPeople(calendarDate("2026-06-01"))
        .map(({ employee, managerEmail }) => ({
          email: employee.email,
          manager: managerEmail,
        }))
        .sort(byEmail),
    );
    expect(new Set(people.map(({ user_id }) => user_id)).size).toBe(people.length);
    for (const person of people) {
      expect([fixture.primary.id, fixture.other.id]).not.toContain(person.id);
      expect(person).toMatchObject({
        is_demo: true,
        terms_id: fixture.termsId,
        user_email: `${person.user_id}@sandbox.invalid`,
      });
    }
    expect(people.find(({ email }) => email === "oliver.bennett@example.com")?.user_id).toBe(
      live.owner.user!.userId,
    );
    expect(
      await sandboxRows(url, 'select name from "user" where id=$1', [live.owner.user!.userId]),
    ).toEqual([{ name: "Oliver Bennett" }]);
    expect(await sandboxRows(url, "select id from files where id=$1", [fixture.fileId])).toEqual(
      [],
    );
    for (const table of ["time_off", "account", "session", "tasks"]) {
      expect(await sandboxRows(url, `select id from ${table}`)).toEqual([]);
    }
  },
);

test("reads Employees and Time off in the same read-only settings snapshot", async ({
  orm,
  seed,
  databaseUrl,
}) => {
  const termsId = await seed.terms("Terms A");
  let readerPid: number | undefined;
  const read = createLiveSettingsExporter(orm, {
    ...timeOffSandboxSeed,
    async read(tx, readRows) {
      const {
        rows: [reader],
      } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      readerPid = reader!.pid;
      const flags =
        await tx.execute(sql`select current_setting('transaction_isolation') as isolation,
        current_setting('transaction_read_only') as read_only`);
      expect(flags.rows).toEqual([{ isolation: "repeatable read", read_only: "on" }]);
      await orm.transaction(async (edit) => {
        await edit.execute(sql`update terms set name='Terms B' where id=${termsId}`);
        await edit.execute(
          sql`update time_off_types set name='Leave B' where type_key='annual_leave'`,
        );
      });
      return timeOffSandboxSeed.read(tx, readRows);
    },
  });
  const snapshot = await read();
  expect(readerPid).toBeTypeOf("number");
  expect(
    await sandboxRows(
      databaseUrl,
      "select pid from pg_stat_activity where pid=$1 and xact_start is not null",
      [readerPid],
    ),
  ).toEqual([]);
  expect(snapshot.employees.terms).toContainEqual({ id: termsId, name: "Terms A", key: null });
  expect(snapshot.timeOff?.timeOffTypes).toContainEqual(
    expect.objectContaining({ typeKey: "annual_leave", name: "Annual leave" }),
  );
  const next = await createLiveSettingsExporter(orm, timeOffSandboxSeed)();
  expect(next.employees.terms).toContainEqual({ id: termsId, name: "Terms B", key: null });
  expect(next.timeOff?.timeOffTypes).toContainEqual(
    expect.objectContaining({ typeKey: "annual_leave", name: "Leave B" }),
  );
});

sandboxTest(
  "restart and update retain local edits, reset refreshes settings on the selected build",
  {
    timeout: 90_000,
  },
  async ({ live, orm, seed }) => {
    const termsId = await seed.terms("Terms A");
    const read = createLiveSettingsExporter(orm, timeOffSandboxSeed);
    let reads = 0;
    const service = createSandboxService({
      ...live.dependencies,
      exportLiveSettings: () => {
        reads++;
        return read();
      },
      prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
    });
    const first = await service.start(live.agent, { ...demoSandbox, startingData });
    async function prepare(runId: string) {
      await service.prepareRun(SYSTEM, runId);
      return claimedDatabase(live, runId);
    }
    const names = (url: string) =>
      sandboxRows(url, "select name from terms where key is null order by name");
    const firstUrl = await prepare(first.runId);
    expect(await names(firstUrl)).toEqual([{ name: "Terms A" }]);
    expect(await sandboxRows(firstUrl, "select id from time_off_policy_assignments")).toEqual([]);
    await sandboxRows(firstUrl, "insert into terms(name) values ('Local edit')");
    await orm.execute(sql`update terms set name='Terms B' where id=${termsId}`);
    await service.stop(live.agent, first);
    const restarted = await service.startStored(live.agent, first);
    const kept = [{ name: "Local edit" }, { name: "Terms A" }];
    expect(await names(await prepare(restarted.runId))).toEqual(kept);
    const example = await storeSandboxExample(live);
    const dedicated = dedicatedSandboxService(live);
    const updated = await dedicated.update(live.agent, {
      sandboxId: first.sandboxId,
      packageIds: [example.packageId],
    });
    expect(await names(await prepare(updated.runId))).toEqual(kept);
    expect(reads).toBe(1);
    const reset = await dedicated.reset(live.agent, first);
    const resetUrl = await prepare(reset.runId);
    expect(await names(resetUrl)).toEqual([{ name: "Terms B" }]);
    expect(
      await sandboxRows(resetUrl, "select count(*)::int as n from employees where is_demo"),
    ).toEqual([{ n: 40 }]);
    expect(await dedicated.read(live.agent, first.sandboxId)).toMatchObject({
      name: demoSandbox.name,
      startingData,
      packages: [{ module: example.entry.moduleId, digest: example.entry.digest }],
    });
    expect(reads).toBe(2);
  },
);

function byEmail(a: { email: string }, b: { email: string }) {
  return a.email.localeCompare(b.email);
}

async function settingsTables(url: string) {
  return Promise.all(
    tables.map(async (table) => ({
      table,
      rows: await sandboxRows<{ id: string }>(url, `select * from ${table} order by id`),
    })),
  );
}

async function claimedDatabase(live: SandboxLive, runId: string) {
  const claim = await live.control.claim(SYSTEM, "AGENT");
  expect(claim?.id).toBe(runId);
  const secrets = await live.control.readRunSecrets(SYSTEM, claim!.credential);
  return secrets!.databaseUrl;
}
