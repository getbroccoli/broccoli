import Big from "big.js";
import { ApplicationError, type FieldError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";

import { type Allowance, allowanceRepository, timeOffPolicyRepository } from "../db";
import { type EmployeeTimeOffType, readTimeOffTypesInTransaction } from "./readTimeOffTypes";

/** What reading the person's cards needs, with the employee locks taken before them. */
export type CardReads = Parameters<typeof readTimeOffTypesInTransaction>[0] & {
  employees: Employees;
};

export async function findAllowance(transact: Transact, id: string): Promise<Allowance> {
  const parsed = parseUuid(id);
  const [allowance] = parsed
    ? await transact((tx) => allowanceRepository(tx).findByIds([parsed]))
    : [];
  if (!allowance) {
    throw new ApplicationError("NOT_FOUND", "No allowance has this id.");
  }
  return allowance;
}

/**
 * Changes the person's current balance and returns that card's figures with what the change
 * returned. Locks as bookings do, so no start date, terms or policy change moves the card in
 * between.
 */
export async function changeCurrentCard<Result>(
  reads: CardReads,
  tx: Tx,
  allowance: Allowance,
  change: (date: CalendarDate) => Promise<Result>,
): Promise<{ card: EmployeeTimeOffType; result: Result }> {
  await lockCardInputs(reads, tx, allowance.employeeId);
  const date = reads.today();
  const onDate = { ...reads, today: () => date };
  if (date > allowance.leaveYearEnd) {
    throw new ApplicationError("CONFLICT", "This leave year has ended.");
  }
  if (!(await currentCardOf(onDate, tx, allowance))) {
    throw invalidInput([{ field: "allowanceId", code: "invalid" }]);
  }
  const result = await change(date);
  const card = await currentCardOf(onDate, tx, allowance);
  if (!card) {
    // Rolls the change back: the locks above keep the card, so this is a bug, not a race.
    throw new Error("The changed allowance is no longer the person's current balance.");
  }
  return { card, result };
}

/**
 * Tells every open tab that reads the person that their time off figures changed, as a record
 * change of theirs would: a balance change is no record's history, and a time off's own change
 * reaches only who may read the person's time off.
 */
export function announceChangedFigures(tx: Tx, employeeId: string, lineId: string): void {
  tx.publish("records.changed", {
    historyId: lineId,
    recordType: "employee",
    recordId: employeeId,
    operation: "UPDATED",
    fields: ["timeOffTypes"],
    causeKind: "EDITED_DIRECTLY",
    causeRef: null,
  });
}

/** The days an admin entered; adds an error to `errors` when they are invalid. */
export function parseDays(field: string, amount: number, errors: FieldError[]): Big {
  const days = Number.isFinite(amount) ? Big(amount) : null;
  if (days === null || !days.round(2).eq(days)) {
    errors.push({ field, code: "invalid" });
  } else if (days.abs().gt(MAX_DAYS)) {
    errors.push({ field, code: "out_of_range" });
  }
  return days ?? Big(0);
}

/** The trimmed reason and the request id of a balance change, checked as `parseDays` checks. */
export function parseReasonAndRequest(
  { comment, requestId }: { comment: string; requestId?: string | null },
  errors: FieldError[],
): { comment: string; requestId: string } {
  const trimmed = comment.trim();
  if (trimmed === "") {
    errors.push({ field: "comment", code: "required" });
  } else if (trimmed.length > MAX_COMMENT_LENGTH) {
    errors.push({ field: "comment", code: "too_long" });
  }
  const parsedRequestId = requestId == null ? crypto.randomUUID() : parseUuid(requestId);
  if (parsedRequestId === null) {
    errors.push({ field: "requestId", code: "invalid" });
  }
  return { comment: trimmed, requestId: parsedRequestId ?? "" };
}

/** The booking note's limit, for the same kind of free text. */
export const MAX_COMMENT_LENGTH = 1_000;

/** Employee writes, then policies, then the person: the order every time off writer takes them. */
async function lockCardInputs(reads: CardReads, tx: Tx, employeeId: string): Promise<void> {
  await reads.employees.trusted(tx).holdWrites();
  await timeOffPolicyRepository(tx).sharePolicies();
  const [locked] = await reads.employees.trusted(tx).lock([employeeId]);
  if (!locked) {
    throw new ApplicationError("NOT_FOUND", "No allowance has this id.");
  }
}

/** The figures of the balance the person's card shows today, if it is this allowance. */
async function currentCardOf(
  reads: CardReads,
  tx: Tx,
  allowance: Allowance,
): Promise<EmployeeTimeOffType | undefined> {
  const types = await readTimeOffTypesInTransaction(reads, tx, [allowance.employeeId]);
  return types.get(allowance.employeeId)?.find(({ allowanceId }) => allowanceId === allowance.id);
}

/** The most a balance changes by, or is set to: a leap year's days. */
const MAX_DAYS = 366;
