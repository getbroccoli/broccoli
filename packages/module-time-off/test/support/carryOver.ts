import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import {
  createLogger,
  employeesHandle,
  testTransactor,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { ensureAllowancesJob } from "../../src";
import { timeOffTypes } from "../../src/db";
import type { CarryOverRule, NewPolicyVersion } from "../../src/domain";
import { readAllowances } from "./readAllowances";
import { OWNER } from "./securityContexts";
import {
  allowanceService,
  bookTimeOffService,
  giveTermsPolicies,
  timeOffService,
} from "./timeOffService";

/** 28 days with bank holidays on top, up to 10 days carrying over until 31 March. */
export const TEN_DAYS_UNTIL_MARCH: CarryOverRule = {
  maxDays: 10,
  useBy: { month: 3, day: 31 },
};

/**
 * A full-time person since 2025 under 28 days plus bank holidays from 2026, with `left` days of
 * 2026 not used, and the ways to move their time on.
 */
export async function seedCarryOverEmployee(
  orm: Orm,
  seed: TestSeed,
  transact: Transact,
  {
    left = 5.5,
    carryOver = TEN_DAYS_UNTIL_MARCH,
    leaveYear = { kind: "leave_year_from_fixed_date", month: 1, day: 1 },
    startDate = "2025-01-01",
  }: {
    startDate?: string;
    left?: number;
    carryOver?: CarryOverRule;
    leaveYear?: NewPolicyVersion["leaveYear"];
  } = {},
) {
  const { id: employeeId } = await seed.employee({ startDate });
  const timeOffTypeId = (await orm.select().from(timeOffTypes)).find(
    ({ typeKey }) => typeKey === "annual_leave",
  )!.id;
  const termsId = await seed.defaultTermsId();
  await giveTermsPolicies(orm, transact, {
    termsId,
    policies: [
      {
        timeOffTypeId,
        version: {
          balance: "balance_from_allowance",
          bankHolidays: "bank_holidays_on_top_of_allowance",
          leaveYear,
          carryOver,
          rules: [
            {
              kind: "yearly_entitlement",
              entitlementDays: 28,
              entitlementDaysPerWeek: 5,
              maxDays: null,
            },
          ],
        },
      },
    ],
  });
  const card = async (today: string) =>
    (await timeOffService(orm, { today }).readTimeOffTypes(OWNER, { employeeIds: [employeeId] }))
      .get(employeeId)!
      .find((type) => type.timeOffType.id === timeOffTypeId)!;
  const first = await card("2026-06-01");
  await allowanceService(orm, { today: "2026-06-01" }).adjustAllowance(OWNER, {
    allowanceId: first.allowanceId!,
    amount: left - first.remaining!,
    comment: "Used before Broccoli",
  });
  return {
    employeeId,
    timeOffTypeId,
    termsId,
    card,
    /** Runs the nightly job as if today were this date. */
    nightlyJob: (today: string) =>
      ensureAllowancesJob({
        timeOff: timeOffService(orm, { today }),
        employees: employeesHandle(orm),
        transact: testTransactor(orm),
        logger: createLogger("silent"),
        today: () => today as CalendarDate,
      })["timeOff.ensureAllowances"]!.run({}),
    /** Books annual leave from one date to another. */
    book: (today: string, startDate: string, endDate: string) =>
      bookTimeOffService(orm, { today }).bookTimeOff(OWNER, {
        employeeId,
        timeOffTypeId,
        startDate,
        endDate,
      }),
    /** The carry-over and opening balance lines of the leave year starting on this date. */
    carryOverLines: async (leaveYearStart: string) =>
      (await readAllowances(orm, employeeId))
        .filter((allowance) => allowance.leaveYearStart === leaveYearStart)
        .flatMap(({ lines }) => lines)
        .filter(({ kind }) => /carr|opening/.test(kind))
        .map(({ kind, amount, effectiveDate, causeKind }) => [
          kind,
          amount,
          effectiveDate,
          causeKind,
        ]),
  };
}
