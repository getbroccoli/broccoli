import Big from "big.js";
import { ApplicationError, type FieldError, invalidInput } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";
import type { Employees } from "@getbroccoli/sdk/employees";
import { authorOf, type HistoryAuthor } from "@getbroccoli/sdk/records";

import { type Allowance, allowanceRepository } from "../db";
import { type AllowanceChange, allowanceHistory } from "../domain";
import {
  announceChangedFigures,
  type CardReads,
  changeCurrentCard,
  findAllowance,
  MAX_COMMENT_LENGTH,
  parseDays,
  parseReasonAndRequest,
} from "./currentCard";
import type { EmployeeTimeOffType } from "./readTimeOffTypes";

/** A balance's history, and the adjustments admins make to it. */
export interface AllowanceService {
  /**
   * Each allowance's changes, newest first, by allowance id; allowances whose person is outside
   * the caller's time off read scope are left out. A changed end date shows as a recalculation to
   * who may not see it.
   */
  readAllowanceHistory(
    ctx: SecurityContext,
    input: { allowanceIds: readonly string[] },
  ): Promise<Map<string, AllowanceChange[]>>;
  /**
   * Adds days to or takes days from the person's current balance with a comment everyone who
   * reads it sees; returns the person's figures for that type. Admins only.
   */
  adjustAllowance(ctx: SecurityContext, input: AdjustmentInput): Promise<EmployeeTimeOffType>;
  /**
   * Undoes one adjustment with a line of the opposite amount, keeping the adjustment in the
   * history; returns the person's figures for that type. Admins only.
   */
  reverseAdjustment(
    ctx: SecurityContext,
    input: { adjustmentId: string; comment?: string | null },
  ): Promise<EmployeeTimeOffType>;
}

export interface AdjustmentInput {
  allowanceId: string;
  /** Days to add (positive) or take (negative). */
  amount: number;
  comment: string;
  /** Made once per adjustment the admin means, so sending it again appends nothing. */
  requestId?: string | null;
}

export function createAllowanceService({
  transact,
  logger,
  employees,
  today = todayInLondon,
}: Pick<ModuleDependencies, "transact" | "logger"> & {
  employees: Employees;
  today?: () => CalendarDate;
}): AllowanceService {
  const reads: CardReads = { employees, today };
  return {
    async readAllowanceHistory(ctx, { allowanceIds }) {
      const ids = allowanceIds.flatMap((id) => parseUuid(id) ?? []);
      const scope = await ctx.recordScope("time_off", "read");
      const { readable, lines } = await transact(async (tx) => {
        const repository = allowanceRepository(tx);
        const readable = (await repository.findByIds(ids)).filter(({ employeeId }) =>
          isInRecordScope(scope, employeeId),
        );
        return { readable, lines: await repository.findLines(readable.map(({ id }) => id)) };
      });
      const endDateReadable = await employees.withReadableEndDate(
        ctx,
        readable.map(({ employeeId }) => employeeId),
      );
      return new Map(
        readable.map(({ id, employeeId }) => {
          const changes = allowanceHistory(lines.get(id) ?? []);
          return [id, endDateReadable.has(employeeId) ? changes : changes.map(withoutEndDate)];
        }),
      );
    },

    async adjustAllowance(ctx, input) {
      const allowance = await findAllowance(transact, input.allowanceId);
      await ctx.requireInScope("time_off", "update", allowance.employeeId);
      const adjustment = parseAdjustment(input);
      const { card, lineId } = await transact((tx) =>
        appendAdjustment(reads, tx, { allowance, adjustment, author: authorOf(ctx) }),
      );
      logger.info(
        {
          allowanceId: allowance.id,
          employeeId: allowance.employeeId,
          timeOffTypeId: allowance.timeOffTypeId,
          amount: adjustment.amount,
          lineId,
          repeated: lineId === null,
        },
        "Adjusted allowance",
      );
      return card;
    },

    async reverseAdjustment(ctx, input) {
      const adjustment = await findAdjustment(transact, input.adjustmentId);
      const allowance = await findAllowance(transact, adjustment.allowanceId);
      await ctx.requireInScope("time_off", "update", allowance.employeeId);
      const reason = parseReversalComment(input.comment);
      const { card, lineId } = await transact((tx) =>
        appendToCurrentCard(reads, tx, allowance, async (effectiveDate) => {
          const reversalId = await allowanceRepository(tx).insertReversal({
            allowanceId: allowance.id,
            adjustmentId: adjustment.id,
            amount: Big(adjustment.amount).neg().toString(),
            effectiveDate,
            reason,
            author: authorOf(ctx),
          });
          if (reversalId === null) {
            throw new ApplicationError("CONFLICT", "This adjustment has been reversed already.");
          }
          announceChangedFigures(tx, allowance.employeeId, reversalId);
          return reversalId;
        }),
      );
      logger.info(
        {
          allowanceId: allowance.id,
          employeeId: allowance.employeeId,
          timeOffTypeId: allowance.timeOffTypeId,
          adjustmentId: adjustment.id,
          lineId,
        },
        "Reversed allowance adjustment",
      );
      return card;
    },
  };
}

/** The change without what tells of an end date: its cause, and the days it gave back. */
function withoutEndDate(change: AllowanceChange): AllowanceChange {
  return change.cause === "end_date_changed"
    ? { ...change, cause: "daily_check", causeDate: null, bookedDays: null }
    : change;
}

type ParsedAdjustment = ReturnType<typeof parseAdjustment>;

async function findAdjustment(
  transact: Transact,
  id: string,
): Promise<{ id: string; allowanceId: string; amount: string }> {
  const parsed = parseUuid(id);
  const adjustment = parsed
    ? await transact((tx) => allowanceRepository(tx).findAdjustmentById(parsed))
    : null;
  if (!adjustment) {
    throw new ApplicationError("NOT_FOUND", "No adjustment has this id.");
  }
  return { id: parsed!, ...adjustment };
}

/**
 * Appends the adjustment to the person's current balance and returns that card's figures; a
 * repeated request appends nothing, and one reused for other values is refused.
 */
async function appendAdjustment(
  reads: CardReads,
  tx: Tx,
  input: { allowance: Allowance; adjustment: ParsedAdjustment; author: HistoryAuthor },
): Promise<{ card: EmployeeTimeOffType; lineId: string | null }> {
  const { allowance, adjustment, author } = input;
  return appendToCurrentCard(reads, tx, allowance, async (effectiveDate) => {
    const repository = allowanceRepository(tx);
    const newLine = {
      allowanceId: allowance.id,
      amount: adjustment.amount,
      effectiveDate,
      reason: adjustment.comment,
      author,
      requestId: adjustment.requestId,
    };
    const lineId = await repository.insertAdjustment(newLine);
    if (lineId === null && !isSameAdjustment(await repository.findAdjustment(newLine), newLine)) {
      throw invalidInput([{ field: "requestId", code: "taken" }]);
    }
    if (lineId !== null) announceChangedFigures(tx, allowance.employeeId, lineId);
    return lineId;
  });
}

/** Appends a line to the person's current balance and returns that card's figures. */
async function appendToCurrentCard(
  reads: CardReads,
  tx: Tx,
  allowance: Allowance,
  append: (effectiveDate: CalendarDate) => Promise<string | null>,
): Promise<{ card: EmployeeTimeOffType; lineId: string | null }> {
  // The line counts for the card's leave year, which may start after today.
  const { card, result } = await changeCurrentCard(reads, tx, allowance, (date) =>
    append(date < allowance.leaveYearStart ? allowance.leaveYearStart : date),
  );
  return { card, lineId: result };
}

function isSameAdjustment(
  saved: { amount: string; reason: string | null } | null,
  submitted: { amount: string; reason: string },
): boolean {
  return (
    saved !== null && Big(saved.amount).eq(submitted.amount) && saved.reason === submitted.reason
  );
}

/** The amount as decimal text, the trimmed comment and the request id; refuses any that is invalid. */
function parseAdjustment({ amount, ...request }: AdjustmentInput) {
  const errors: FieldError[] = [];
  const days = parseDays("amount", amount, errors);
  if (days.eq(0) && errors.length === 0) {
    errors.push({ field: "amount", code: "invalid" });
  }
  const parsed = parseReasonAndRequest(request, errors);
  if (errors.length > 0) {
    throw invalidInput(errors);
  }
  return { amount: days.toString(), ...parsed };
}

/** The trimmed reason for a reversal, null when blank; refuses one over the comment limit. */
function parseReversalComment(comment: string | null | undefined): string | null {
  const trimmed = comment?.trim() ?? "";
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw invalidInput([{ field: "comment", code: "too_long" }]);
  }
  return trimmed === "" ? null : trimmed;
}
