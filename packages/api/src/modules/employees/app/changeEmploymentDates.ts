import { invalidInput } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { employeeNotFound } from "@getbroccoli/sdk/employees";
import type { FieldChange } from "@getbroccoli/sdk/records";

import { employeeRepository, employmentRepository } from "../db";
import { employeeChanges, type EmploymentPeriod, employmentDatesOf } from "../domain";

/** The start of the first employment and the end of the latest; `undefined` keeps a date, null clears it. */
interface SentDates {
  startDate: CalendarDate | null | undefined;
  endDate: CalendarDate | null | undefined;
}

/**
 * Moves the employee's start and end dates and returns the history changes; refuses an employment
 * ending before it starts and an employee deleted meanwhile.
 */
export async function changeEmploymentDates(
  tx: Tx,
  employeeId: string,
  sent: SentDates,
): Promise<FieldChange[]> {
  if (sent.startDate === undefined && sent.endDate === undefined) return [];
  const employments = employmentRepository(tx);
  // In the order an update takes them, so the read sees dates committed while it waited.
  await employments.lockForWrites();
  await employeeRepository(tx).lockByIds([employeeId]);
  const periods = (await employments.findPeriods([employeeId])).get(employeeId);
  if (!periods) {
    throw employeeNotFound();
  }
  const before = employmentDatesOf(periods);
  const after = {
    startDate: sent.startDate === undefined ? before.startDate : sent.startDate,
    endDate: sent.endDate === undefined ? before.endDate : sent.endDate,
  };
  refuseEndBeforeStart(periods, sent);
  const startMoves = after.startDate !== before.startDate;
  const endMoves = after.endDate !== before.endDate;
  // Opened first, so moving both never leaves an employment ending before it starts.
  if (startMoves && endMoves) await employments.setEndDate(employeeId, null);
  if (startMoves) {
    await employments.setStartDate(employeeId, after.startDate);
    tx.publish("employees.start_date_changed", {
      employeeId,
      startDate: after.startDate,
      previousStartDate: before.startDate,
    });
  }
  if (endMoves) {
    await employments.setEndDate(employeeId, after.endDate);
    tx.publish("employees.end_date_changed", {
      employeeId,
      endDate: after.endDate,
      previousEndDate: before.endDate,
    });
  }
  return employeeChanges(before, after);
}

function refuseEndBeforeStart(periods: readonly EmploymentPeriod[], sent: SentDates): void {
  const moved = periods.map((period, index) => ({
    startDate: index === 0 && sent.startDate !== undefined ? sent.startDate : period.startDate,
    endDate:
      index === periods.length - 1 && sent.endDate !== undefined ? sent.endDate : period.endDate,
  }));
  const endsBeforeStart = moved.findIndex(
    ({ startDate, endDate }) => startDate && endDate && endDate < startDate,
  );
  if (endsBeforeStart === -1) return;
  const movedEnd = sent.endDate !== undefined && endsBeforeStart === periods.length - 1;
  throw invalidInput([
    movedEnd
      ? { field: "endDate", code: "before_start" }
      : { field: "startDate", code: "after_end" },
  ]);
}
