import Big from "big.js";
import { invalidInput } from "@getbroccoli/sdk";
import { type CalendarDate, isWithin } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { authorOf } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type Allowance,
  allowanceRepository,
  carryOverRepository,
  type SetByAdminLine,
} from "../db";
import { type AllowanceCause, type TimeOffFigures, timeOffFigures } from "../domain";
import { announceChangedFigures, type CardReads, type parseReasonAndRequest } from "./currentCard";
import type { BalanceChange } from "./parseBalanceChange";
import type { TimeOffService } from "./timeOffService";

export type BalanceChangeDependencies = CardReads & {
  timeOff: Pick<TimeOffService, "ensureAllowances">;
};

type ReasonAndRequest = ReturnType<typeof parseReasonAndRequest>;

/**
 * Brings the leave year to the change's total and runs the engine, which works out what expired;
 * a repeated request writes nothing, and one reused for other values is refused.
 */
export async function applyBalanceChange(
  { timeOff, today }: Pick<BalanceChangeDependencies, "timeOff" | "today">,
  ctx: SecurityContext,
  tx: Tx,
  {
    allowance,
    change,
    request,
  }: { allowance: Allowance; change: BalanceChange; request: ReasonAndRequest },
): Promise<{ target: Allowance; before: TimeOffFigures; lineId: string | null }> {
  const { employeeId } = allowance;
  // First as it stands: the next leave year may not exist yet, or today's check may not have run.
  // Its own cause keeps those lines out of the admin's change in the history.
  await timeOff.ensureAllowances(ctx, tx, {
    employeeIds: [employeeId],
    cause: { kind: "DAILY_CHECK", ref: today() },
    alsoFor: change.leaveYearDate > allowance.leaveYearEnd ? change.leaveYearDate : undefined,
  });
  const target = await findLeaveYear(tx, allowance, change);
  const { causeKind, causeRef } = change;
  if (
    causeKind === "carried_over_days_set" &&
    causeRef !== null &&
    !isWithin(causeRef, target.leaveYearStart, target.leaveYearEnd)
  ) {
    throw invalidInput([{ field: "useBy", code: "out_of_range" }]);
  }
  const before = await readFigures(tx, target);
  if (await isRepeated(tx, target, change, request)) {
    return { target, before, lineId: null };
  }
  const lineId = await insertChange(tx, target, before, {
    change,
    request,
    author: authorOf(ctx),
  });
  await timeOff.ensureAllowances(ctx, tx, { employeeIds: [employeeId], cause: causeOf(change) });
  announceChangedFigures(tx, employeeId, lineId);
  return { target, before, lineId };
}

/** The leave year's figures as its ledger stands. */
export async function readFigures(tx: Tx, { id }: Allowance): Promise<TimeOffFigures> {
  return timeOffFigures((await allowanceRepository(tx).findSumsByKind([id])).get(id) ?? []);
}

function causeOf({ causeKind, causeRef }: BalanceChange): AllowanceCause {
  return {
    kind: causeKind === "carried_over_days_set" ? "CARRIED_OVER_DAYS_SET" : "OPENING_BALANCE_SET",
    ref: causeRef,
  };
}

async function findLeaveYear(
  tx: Tx,
  allowance: Allowance,
  { leaveYearDate, causeKind }: BalanceChange,
): Promise<Allowance> {
  const own = await allowanceRepository(tx).findByEmployees([allowance.employeeId]);
  const target = own.find(
    ({ timeOffTypeId, leaveYearStart, leaveYearEnd }) =>
      timeOffTypeId === allowance.timeOffTypeId &&
      isWithin(leaveYearDate, leaveYearStart, leaveYearEnd),
  );
  if (!target) {
    // They leave, or stop having this type, before the next leave year.
    const field = causeKind === "opening_balance_set" ? "asOf" : "leaveYear";
    throw invalidInput([{ field, code: "invalid" }]);
  }
  return target;
}

async function isRepeated(
  tx: Tx,
  { id: allowanceId }: Allowance,
  { causeKind, causeRef, days }: BalanceChange,
  { requestId, comment }: ReasonAndRequest,
): Promise<boolean> {
  const saved = await carryOverRepository(tx).findRequest({ allowanceId, causeKind }, requestId);
  if (saved && (saved.days !== days || saved.causeRef !== causeRef || saved.reason !== comment)) {
    throw invalidInput([{ field: "requestId", code: "taken" }]);
  }
  return saved !== null;
}

/** Writes the lines that bring the leave year to the total; returns the id of the one naming it. */
async function insertChange(
  tx: Tx,
  target: Allowance,
  before: TimeOffFigures,
  {
    change,
    request,
    author,
  }: { change: BalanceChange; request: ReasonAndRequest; author: SetByAdminLine["author"] },
): Promise<string> {
  const { causeKind, causeRef, days } = change;
  const carryOvers = carryOverRepository(tx);
  const insert = (
    kind: SetByAdminLine["kind"],
    line: { amount: Big; effectiveDate: CalendarDate },
  ) =>
    carryOvers.insertSetByAdmin(
      {
        allowanceId: target.id,
        kind,
        causeKind,
        causeRef,
        amount: line.amount.toString(),
        effectiveDate: line.effectiveDate,
        reason: request.comment,
        author,
      },
      { requestId: request.requestId, days },
    );
  const isOpening = causeKind === "opening_balance_set";
  const carried = (await carryOvers.findFixed([target.id])).get(target.id)?.days ?? 0;
  await carryOvers.setExpiry([target.id], isOpening ? null : causeRef);
  // An opening balance is everything they have left, so it takes the place of carried days.
  const carriedLineId = await insert("carried_over", {
    amount: Big(isOpening ? 0 : days).minus(carried),
    effectiveDate: target.leaveYearStart,
  });
  if (!isOpening) {
    return carriedLineId;
  }
  const asOf = causeRef!;
  const leaveFromThen = (await allowanceRepository(tx).findEngineSums([target.id]))
    .get(target.id)!
    .filter(({ bookedDate }) => bookedDate != null && bookedDate >= asOf)
    .reduce((sum, { amount }) => sum.minus(amount), Big(0));
  return insert("opening_balance", {
    amount: Big(days).minus(leaveFromThen).minus(Big(before.remaining).minus(before.carriedOver)),
    effectiveDate: asOf,
  });
}
