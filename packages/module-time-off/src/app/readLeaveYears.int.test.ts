import {
  calendarDate,
  carryOverService,
  expect,
  giveTermsPolicies,
  OWNER,
  ownTimeOffRulesService,
  readAllowances,
  seedCarryOverEmployee,
  seedTermsWeek,
  signedIn,
  test,
  timeOffService,
} from "#test/support";

const TODAY = "2026-12-15";

test("rules that start next year give next year's balance now", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee({ startDate: "2025-01-01" });
  const timeOff = timeOffService(orm, { today: TODAY });
  const { timeOffTypes } = await timeOff.listTimeOffTypes(OWNER);
  const annual = timeOffTypes.find(({ timeOffType }) => timeOffType.typeKey === "annual_leave")!;

  await ownTimeOffRulesService(orm, { today: TODAY }).setOwnRules(OWNER, {
    employeeId,
    timeOffTypeId: annual.timeOffType.id,
    startDate: "2027-01-01",
    rules: twentyEightDays,
  });

  const [type] = (await timeOff.readTimeOffTypes(OWNER, { employeeIds: [employeeId] })).get(
    employeeId,
  )!;
  expect(type).toMatchObject({
    periodStart: "2027-01-01",
    startsOn: "2027-01-01",
    entitlement: 36,
    remaining: 28,
  });
  await carryOverService(orm, { today: TODAY }).setOpeningBalance(OWNER, {
    allowanceId: type!.allowanceId!,
    daysLeft: 5.5,
    asOf: "2027-01-01",
    comment: "Moved from the old tool",
    requestId: "5d1c2a86-2d0b-4b57-9a43-5b0b1f6f3a01",
  });
  expect(
    (await timeOff.readLeaveYears(OWNER, { employeeIds: [employeeId] })).get(employeeId),
  ).toMatchObject([{ periodStart: "2027-01-01", remaining: 5.5 }]);
});

test("reads each open leave year, and the one a later date is in, and saves nothing", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId } = await seedCarryOverEmployee(orm, seed, transact);
  const before = await readAllowances(orm, employeeId);
  const timeOff = timeOffService(orm, { today: TODAY });

  const years = await timeOff.readLeaveYears(OWNER, {
    employeeIds: [employeeId],
    from: calendarDate("2028-02-01"),
  });

  expect(years.get(employeeId)).toMatchObject([
    { periodStart: "2026-01-01", periodEnd: "2026-12-31", remaining: 5.5 },
    { periodStart: "2028-01-01", periodEnd: "2028-12-31", remaining: 28 },
  ]);
  expect(await readAllowances(orm, employeeId)).toEqual(before);
});

test("reads the balances a move to other terms would leave", async ({ orm, seed, transact }) => {
  const { employeeId } = await seedCarryOverEmployee(orm, seed, transact);
  const termsId = await seed.terms("Twenty days");
  await seedTermsWeek(orm, { termsId, startDate: "2020-01-01" });
  await giveTermsPolicies(orm, transact, {
    termsId,
    policies: [{ key: "uk_20_days_plus_bank_holidays" }],
  });
  const timeOff = timeOffService(orm, { today: TODAY });
  const from = calendarDate("2027-01-01");

  const moved = await timeOff.readLeaveYears(OWNER, {
    employeeIds: [employeeId],
    from,
    move: { termsId, startDate: from },
  });

  expect(moved.get(employeeId)?.find(({ periodStart }) => periodStart === from)?.remaining).toBe(
    20,
  );
  const kept = await timeOff.readLeaveYears(OWNER, { employeeIds: [employeeId], from });
  expect(kept.get(employeeId)?.find(({ periodStart }) => periodStart === from)?.remaining).toBe(28);
});

test("leaves out people whose time off the caller may not read", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId } = await seedCarryOverEmployee(orm, seed, transact);
  const colleague = await seed.employee({ startDate: "2025-01-01" });

  const years = await timeOffService(orm, { today: TODAY }).readLeaveYears(
    signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] }),
    { employeeIds: [employeeId, colleague.id] },
  );

  expect([...years.keys()]).toEqual([colleague.id]);
});

const twentyEightDays = {
  balance: "balance_from_allowance" as const,
  leaveYear: { kind: "leave_year_from_fixed_date" as const, month: 1, day: 1 },
  bankHolidays: "bank_holidays_on_top_of_allowance" as const,
  entitlementDays: 28,
  entitlementDaysPerWeek: 5,
};
