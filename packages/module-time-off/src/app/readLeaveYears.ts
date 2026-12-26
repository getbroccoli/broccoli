import { parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { Employees, TermsMovePreview } from "@getbroccoli/sdk/employees";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { allowanceRepository } from "../db";
import { timeOffFigures, type TimeOffType } from "../domain";
import { datedPolicies, readPeople } from "./readPeople";
import { byTypeOrder } from "./readTimeOffTypes";
import { rolledBack } from "./rolledBack";
import type { TimeOffService } from "./timeOffService";

/** A person's balance of one type for one leave year, in days. */
export interface LeaveYearBalance {
  timeOffType: TimeOffType;
  periodStart: CalendarDate;
  periodEnd: CalendarDate;
  entitlement: number;
  carriedOver: number;
  remaining: number;
}

export interface LeaveYearsInput {
  employeeIds: readonly string[];
  /** Reads them as they would be after this move to other terms. */
  move?: TermsMovePreview;
  /** A day of a later leave year to read too. */
  from?: CalendarDate;
}

interface Dependencies {
  timeOff: Pick<TimeOffService, "ensureAllowances">;
  employees: Employees;
  today: () => CalendarDate;
}

/**
 * Each in-scope person's balances for the leave years that have not ended and the later one `from`
 * is in, by id: the engine runs and is rolled back. Ids the caller may not read are left out.
 */
export async function readLeaveYears(
  { transact, ...dependencies }: Dependencies & { transact: Transact },
  ctx: SecurityContext,
  { employeeIds, ...input }: LeaveYearsInput,
): Promise<Map<string, LeaveYearBalance[]>> {
  const scope = await ctx.recordScope("time_off", "read");
  const ids = [...new Set(employeeIds.map(parseUuid))].filter(
    (id): id is string => id !== null && isInRecordScope(scope, id),
  );
  if (ids.length === 0) return new Map();
  return rolledBack(transact, (tx) =>
    calculateLeaveYears(dependencies, ctx, tx, { ...input, employeeIds: ids }),
  );
}

/**
 * Trusted, inside a transaction that is rolled back: runs the engine, then reads each person's
 * balances in type order, oldest leave year first.
 */
export async function calculateLeaveYears(
  { timeOff, employees, today }: Dependencies,
  ctx: SecurityContext,
  tx: Tx,
  { employeeIds, move, from }: LeaveYearsInput,
): Promise<Map<string, LeaveYearBalance[]>> {
  await timeOff.ensureAllowances(ctx, tx, {
    employeeIds,
    cause: { kind: "DAILY_CHECK", ref: today() },
    // An ended year created now would carry days this preview's reader never gets.
    alsoFor: from && from > today() ? from : undefined,
    move,
  });
  const { people, policies } = await readPeople(employees, tx, employeeIds, { move });
  const typeOf = new Map(policies.map(({ timeOffType }) => [timeOffType.id, timeOffType]));
  const open = people.flatMap((person) =>
    person.allowances.filter(
      (allowance) =>
        allowance.leaveYearEnd >= today() &&
        datedPolicies(person, allowance).some(
          ({ balance }) => balance === "balance_from_allowance",
        ),
    ),
  );
  const sums = await allowanceRepository(tx).findSumsByKind(open.map(({ id }) => id));
  const years = open
    .map(({ id, employeeId, timeOffTypeId, leaveYearStart, leaveYearEnd }) => {
      const { entitlement, carriedOver, remaining } = timeOffFigures(sums.get(id) ?? []);
      return {
        employeeId,
        timeOffType: typeOf.get(timeOffTypeId)!,
        periodStart: leaveYearStart,
        periodEnd: leaveYearEnd,
        entitlement,
        carriedOver,
        remaining,
      };
    })
    .toSorted(
      (a, b) =>
        byTypeOrder(a.timeOffType, b.timeOffType) || a.periodStart.localeCompare(b.periodStart),
    );
  const byPerson = Map.groupBy(years, ({ employeeId }) => employeeId);
  return new Map(people.map(({ employeeId }) => [employeeId, byPerson.get(employeeId) ?? []]));
}
