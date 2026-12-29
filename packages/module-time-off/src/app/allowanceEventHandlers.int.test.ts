import { sql } from "@getbroccoli/sdk/db";
import { assert } from "vitest";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { ormOf } from "@getbroccoli/sdk/db";

import {
  seedOwnWeek,
  seedWorkingPattern,
  bookTimeOffService,
  readTermsPolicies,
  employeeRepository,
  employeeServices,
  employeeSetup,
  employmentRepository,
  expect,
  giveDefaultTermsStatutoryMinimum,
  giveTermsPolicies,
  OWNER,
  readAllowances,
  termsPublishService,
  test,
  timeOffService,
  transactWithTimeOffEvents,
  workingPatternService,
} from "#test/support";

test("an imported batch gets allowances and replaying its event appends no duplicate lines", async ({
  orm,
  seed,
  transact,
}) => {
  await giveDefaultTermsStatutoryMinimum(orm, seed, transact);
  const dispatching = transactWithTimeOffEvents(orm);

  const { idsByEmail } = await dispatching((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [
        { firstName: "Sam", lastName: "Stone", email: "sam@example.com", startDate: "2025-01-01" },
        {
          firstName: "Robin",
          lastName: "Reed",
          email: "robin@example.com",
          startDate: "2026-10-12",
        },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );
  const ids = [...idsByEmail.values()];
  const before = await Promise.all(ids.map((id) => readAllowances(orm, id)));
  expect(before).toMatchObject([
    [{ typeKey: "annual_leave", total: 20 }],
    [{ typeKey: "annual_leave", total: 4.5 }],
  ]);

  await dispatching((tx) => {
    tx.publish("employees.added", { employeeIds: ids });
    return Promise.resolve();
  });

  expect(await Promise.all(ids.map((id) => readAllowances(orm, id)))).toEqual(before);
});

test("adding a person writes no allowance when no policy is linked", async ({ orm }) => {
  const employees = employeeServices(orm);

  const employee = await employees.createEmployee(OWNER, {
    firstName: "Sam",
    lastName: "Stone",
    email: "sam.stone@example.com",
    startDate: "2025-01-01",
  });

  assert(employee);
  expect(await readAllowances(orm, employee.id)).toEqual([]);
});

test("adding a person grants Annual leave before returning when England and Wales terms have a policy", async ({
  orm,
  seed,
  transact,
}) => {
  const termsId = await seed.defaultTermsId();
  await giveTermsPolicies(orm, transact, { termsId, policies: [{ key: "uk_statutory_minimum" }] });

  const employee = await employeeServices(orm).createEmployee(OWNER, {
    firstName: "Sam",
    lastName: "Stone",
    email: "sam.stone@example.com",
    startDate: "2025-01-01",
  });

  assert(employee);
  const allowances = await readAllowances(orm, employee.id);
  expect(allowances).toMatchObject([
    {
      typeKey: "annual_leave",
      leaveYearStart: "2026-01-01",
      leaveYearEnd: "2026-12-31",
      total: 20,
    },
  ]);
  expect(allowances[0]!.lines.map(({ causeKind, causeRef }) => ({ causeKind, causeRef }))).toEqual(
    Array.from({ length: 9 }, () => ({ causeKind: "employee_added", causeRef: null })),
  );
});

test(
  "a change to a person's email and start date and turning time off on that overlap both complete",
  { timeout: 10_000 },
  async ({ orm, seed, transact, signal }) => {
    const employee = await seed.employee({ startDate: "2025-01-01" });
    const startDate = parseCalendarDate("2026-10-12")!;
    const service = timeOffService(orm);
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const releaseLock = () => release.resolve();
    // Release on timeout too, so a blocked grant cannot strand database cleanup.
    signal.addEventListener("abort", releaseLock, { once: true });
    const changing = transactWithTimeOffEvents(orm)(async (tx) => {
      await employeeRepository(tx).update(employee.id, { email: "new.address@example.com" });
      locked.resolve();
      await release.promise;
      await employmentRepository(tx).setStartDate(employee.id, startDate);
      tx.publish("employees.start_date_changed", {
        employeeId: employee.id,
        startDate,
        previousStartDate: parseCalendarDate("2025-01-01")!,
      });
    });
    await Promise.race([locked.promise, changing]);
    const linkPid = Promise.withResolvers<number>();
    const linking = transact(async (tx) => {
      const { rows } = await ormOf(tx).execute<{ pid: number }>(
        sql`select pg_backend_pid() as pid`,
      );
      linkPid.resolve(rows[0]!.pid);
      return service.turnOnTimeOff(OWNER, tx, {
        terms: [
          {
            bankHolidayCalendar: "GB-ENG",
            workingWeek: "monday_to_friday_7_5_hours",
            annualLeavePolicyKey: "uk_statutory_minimum",
          },
        ],
        locationTerms: [],
      });
    });
    const results = Promise.allSettled([changing, linking]);

    try {
      const pid = await linkPid.promise;
      while (true) {
        signal.throwIfAborted();
        const { rows } = await orm.execute<{ waiting: boolean }>(sql`
          select exists (select from pg_locks where pid = ${pid} and not granted) as waiting
        `);
        if (rows[0]!.waiting) {
          break;
        }
      }
      release.resolve();

      expect(await results).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
      expect(await readAllowances(orm, employee.id)).toMatchObject([
        { typeKey: "annual_leave", total: 4.5 },
      ]);
    } finally {
      release.resolve();
      signal.removeEventListener("abort", releaseLock);
      await results;
    }
  },
);

test.for([
  {
    booking: "in August",
    startDate: "2026-08-03",
    endDate: "2026-08-07",
    used: 0,
    remaining: 12.5,
  },
  {
    booking: "across the end date",
    startDate: "2026-06-29",
    endDate: "2026-07-03",
    used: 2,
    remaining: 10.5,
  },
])(
  "only counts days through Sam's last day for a booking $booking and restores the rest on clearing",
  async ({ startDate, endDate, used, remaining }, { orm, seed, transact }) => {
    const { id } = await seed.employee({ firstName: "Sam", startDate: "2025-01-01" });
    // Outside the UK, bank holidays stay out of the 25-day allowance.
    const { versionId } = await seedWorkingPattern(orm, { bankHolidayCalendar: "DE-BE" });
    await seedOwnWeek(orm, { employeeId: id, versionId, startDate: "2025-01-01" });
    const termsId = await seed.defaultTermsId();
    await giveTermsPolicies(orm, transact, {
      termsId,
      policies: [{ key: "uk_25_days_plus_bank_holidays" }],
    });
    const [annual] = await readTermsPolicies(orm, termsId);
    await bookTimeOffService(orm, { today: "2026-06-01" }).bookTimeOff(OWNER, {
      employeeId: id,
      timeOffTypeId: annual!.timeOffTypeId,
      startDate,
      endDate,
    });
    const employees = employeeServices(orm);
    const figures = async () =>
      (await timeOffService(orm).readTimeOffTypes(OWNER, { employeeIds: [id] })).get(id);
    expect(await figures()).toMatchObject([{ entitlement: 25, used: 5, remaining: 20 }]);

    await employees.updateEmployee(OWNER, { id, endDate: "2026-06-30" });

    expect(await figures()).toMatchObject([{ entitlement: 12.5, used, remaining }]);

    await employees.updateEmployee(OWNER, { id, endDate: null });

    expect(await figures()).toMatchObject([{ entitlement: 25, used: 5, remaining: 20 }]);
  },
);

test("moving a start date to October appends corrections and keeps the earlier allowance lines", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const termsId = await seed.defaultTermsId();
  await giveTermsPolicies(orm, transact, { termsId, policies: [{ key: "uk_statutory_minimum" }] });
  const [before] = await readAllowances(orm, employee.id);
  expect(before!.total).toBe(20);

  await employeeServices(orm).updateEmployee(OWNER, { id: employee.id, startDate: "2026-10-12" });

  const allowances = await readAllowances(orm, employee.id);
  expect(allowances).toMatchObject([{ typeKey: "annual_leave", total: 4.5 }]);
  const lines = allowances[0]!.lines;
  expect(lines.slice(0, before!.lines.length)).toEqual(before!.lines);
  const appended = lines.slice(before!.lines.length);
  expect(appended.length).toBeGreaterThan(0);
  expect(
    appended.every(
      (line) => line.causeKind === "start_date_changed" && line.causeRef === "2026-10-12",
    ),
  ).toBe(true);
});

test("a September working pattern change reduces the grant and restores December bank holidays", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const termsId = await seed.defaultTermsId();
  await giveTermsPolicies(orm, transact, { termsId, policies: [{ key: "uk_statutory_minimum" }] });
  const [before] = await readAllowances(orm, employee.id);
  expect(before!.total).toBe(20);
  const patterns = workingPatternService(orm, { transact: transactWithTimeOffEvents(orm) });

  const draft = await patterns.saveWorkingPattern(OWNER, {
    termsId,
    bankHolidayCalendar: "GB-ENG",
    minutes: [0, 450, 450, 450, 0, 0, 0],
  });
  await termsPublishService(orm).publishTerms(OWNER, {
    termsId,
    versions: [draft],
    startDate: "2026-09-01",
    owners: [{ termsId }],
  });

  const allowances = await readAllowances(orm, employee.id);
  expect(allowances).toMatchObject([{ typeKey: "annual_leave", total: 18.5 }]);
  const lines = allowances[0]!.lines;
  expect(lines.slice(0, before!.lines.length)).toEqual(before!.lines);
  const appended = lines.slice(before!.lines.length);
  expect(appended).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "entitlement_grant", amount: -3.743562 }),
    ]),
  );
  expect(
    appended.every(
      (line) => line.causeKind === "working_pattern_changed" && line.causeRef === "2026-09-01",
    ),
  ).toBe(true);
  for (const [date, amount] of [
    ["2026-08-31", -1],
    ["2026-12-25", 0],
    ["2026-12-28", 0],
  ] as const) {
    expect(
      lines
        .filter((line) => line.kind === "bank_holiday_taken" && line.effectiveDate === date)
        .reduce((sum, line) => sum + line.amount, 0),
    ).toBe(amount);
  }
});
