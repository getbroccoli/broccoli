import {
  calendarDate,
  expect,
  OWNER,
  ownTimeOffRulesService,
  readAllowances,
  seedCarryOverEmployee,
  test,
  timeOffService,
} from "#test/support";

const TODAY = "2026-12-15";
const NEXT_YEAR = calendarDate("2027-01-01");

test("shows what own rules would leave, saves nothing, and matches the change made", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId, timeOffTypeId } = await seedCarryOverEmployee(orm, seed, transact);
  const stored = await readAllowances(orm, employeeId);
  const service = ownTimeOffRulesService(orm, { today: TODAY });
  const input = { employeeId, timeOffTypeId, startDate: NEXT_YEAR, rules: thirtyDays };

  const preview = await service.previewOwnRules(OWNER, input);

  expect(preview.before).toMatchObject([
    { periodStart: "2026-01-01", remaining: 5.5 },
    { periodStart: NEXT_YEAR, remaining: 28 },
  ]);
  expect(preview.after).toMatchObject([
    { periodStart: "2026-01-01", remaining: 5.5 },
    { periodStart: NEXT_YEAR, remaining: 30 },
  ]);
  expect(await readAllowances(orm, employeeId)).toEqual(stored);

  await service.setOwnRules(OWNER, input);
  const made = await timeOffService(orm, { today: TODAY }).readLeaveYears(OWNER, {
    employeeIds: [employeeId],
    from: NEXT_YEAR,
  });
  expect(made.get(employeeId)).toEqual(preview.after);
});

test("a change partway through the year previews this year's new balance", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId, timeOffTypeId } = await seedCarryOverEmployee(orm, seed, transact);
  const service = ownTimeOffRulesService(orm, { today: "2026-06-01" });
  const input = { employeeId, timeOffTypeId, startDate: "2026-07-01", rules: thirtyDays };

  const preview = await service.previewOwnRules(OWNER, input);
  await service.setOwnRules(OWNER, input);

  const made = await timeOffService(orm).readLeaveYears(OWNER, { employeeIds: [employeeId] });
  expect(made.get(employeeId)).toEqual(preview.after);
  expect(preview.after[0]!.entitlement).toBeGreaterThan(preview.before[0]!.entitlement);
});

test("a change from a leave year that has ended previews the balance it stores", async ({
  orm,
  seed,
  transact,
}) => {
  const leaveYear = { ...thirtyDays.leaveYear, month: 4 };
  const { timeOffTypeId } = await seedCarryOverEmployee(orm, seed, transact, { leaveYear });
  const { id: employeeId } = await seed.employee({ startDate: "2025-01-01" });
  const today = "2027-06-01";
  const service = ownTimeOffRulesService(orm, { today });
  const rules = { ...thirtyDays, leaveYear };
  const input = { employeeId, timeOffTypeId, startDate: "2027-02-01", rules };

  const preview = await service.previewOwnRules(OWNER, input);
  await service.setOwnRules(OWNER, input);

  const made = await timeOffService(orm, { today }).readLeaveYears(OWNER, {
    employeeIds: [employeeId],
  });
  expect(made.get(employeeId)).toEqual(preview.after);
});

test("refuses what the change refuses", async ({ orm, seed, transact }) => {
  const { employeeId, timeOffTypeId } = await seedCarryOverEmployee(orm, seed, transact);
  const { previewOwnRules } = ownTimeOffRulesService(orm, { today: TODAY });
  const input = { employeeId, timeOffTypeId, startDate: NEXT_YEAR, rules: thirtyDays };
  const unknown = "5d1c2a86-2d0b-4b57-9a43-5b0b1f6f3a01";

  await expect(previewOwnRules(OWNER, { ...input, employeeId: unknown })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(previewOwnRules(OWNER, { ...input, timeOffTypeId: unknown })).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
  await expect(previewOwnRules(OWNER, { ...input, startDate: "2025-01-01" })).rejects.toMatchObject(
    { code: "INVALID_INPUT", fieldErrors: [{ field: "startDate" }] },
  );
  await expect(
    previewOwnRules(OWNER, { ...input, rules: { ...thirtyDays, entitlementDays: -1 } }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

const thirtyDays = {
  balance: "balance_from_allowance" as const,
  leaveYear: { kind: "leave_year_from_fixed_date" as const, month: 1, day: 1 },
  bankHolidays: "bank_holidays_on_top_of_allowance" as const,
  entitlementDays: 30,
  entitlementDaysPerWeek: 5,
};
