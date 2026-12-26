import { and, countDistinct, eq, gte, ne, sql } from "@getbroccoli/sdk/db";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { anyOf, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { HistoryAuthor } from "@getbroccoli/sdk/records";

import type { LedgerLineKind, LedgerSum, NewLedgerLine, StoredLedgerLine } from "../domain";
import { allowanceLedgerLines } from "./allowanceLedgerLinesTable";
import { allowances } from "./allowancesTable";
import { timeOffDays } from "./timeOffDaysTable";

/** One person's allowance for one type and leave year. */
export interface Allowance {
  id: string;
  employeeId: string;
  timeOffTypeId: string;
  leaveYearStart: CalendarDate;
  leaveYearEnd: CalendarDate;
  /** The last day to use the days carried into this leave year; null when they do not expire. */
  carryOverExpiresOn: CalendarDate | null;
}

/** Allowances and their ledger lines, inside a transaction. */
export interface AllowanceRepository {
  findByEmployees(employeeIds: readonly string[]): Promise<Allowance[]>;
  findByIds(ids: readonly string[]): Promise<Allowance[]>;
  /** How many people have an allowance whose leave year ends on `date` or later. */
  countEmployeesWithAllowanceUntil(date: CalendarDate): Promise<number>;
  insert(
    newAllowances: readonly Omit<Allowance, "id" | "carryOverExpiresOn">[],
  ): Promise<Allowance[]>;
  /** What the engine's lines of each identity add up to, by allowance id. */
  findEngineSums(allowanceIds: readonly string[]): Promise<Map<string, LedgerSum[]>>;
  /** What each allowance's lines of each kind add up to, by allowance id. */
  findSumsByKind(
    allowanceIds: readonly string[],
  ): Promise<Map<string, { kind: LedgerLineKind; amount: number }[]>>;
  /** Appends the lines, skipping those whose idempotency key is taken; returns how many it added. */
  insertLines(lines: readonly NewLedgerLine[]): Promise<number>;
  /** Each allowance's lines, by allowance id. */
  findLines(allowanceIds: readonly string[]): Promise<Map<string, StoredLedgerLine[]>>;
  /** Appends one manual adjustment and returns its id; null when its request was appended before. */
  insertAdjustment(adjustment: NewAdjustment): Promise<string | null>;
  /** The adjustment appended for this request, if any. */
  findAdjustment(
    request: Pick<NewAdjustment, "allowanceId" | "requestId">,
  ): Promise<{ amount: string; reason: string | null } | null>;
  /**
   * Days each time off takes from allowances now, minus its booked days' lines on allowances that
   * grant days, by time off id; time off with none, such as of a type without an allowance or
   * unlimited, is absent.
   */
  findDeductedDays(timeOffIds: readonly string[]): Promise<Map<string, number>>;
  /** The adjustment line with this id; null when there is none or the line is no adjustment. */
  findAdjustmentById(id: string): Promise<{ allowanceId: string; amount: string } | null>;
  /** Appends the reversal of an adjustment and returns its id; null when it was reversed before. */
  insertReversal(reversal: NewReversal): Promise<string | null>;
}

/** Days someone added to or took from an allowance, with their comment. */
export interface NewAdjustment {
  allowanceId: string;
  /** Days with at most two decimal places. */
  amount: string;
  effectiveDate: CalendarDate;
  reason: string;
  author: HistoryAuthor;
  /** One per adjustment meant, so a repeated request appends nothing. */
  requestId: string;
}

/** A line undoing one adjustment, with an optional reason. */
export interface NewReversal {
  allowanceId: string;
  adjustmentId: string;
  /** Minus the adjustment's amount. */
  amount: string;
  effectiveDate: CalendarDate;
  reason: string | null;
  author: HistoryAuthor;
}

export function allowanceRepository(tx: Tx): AllowanceRepository {
  const orm = () => ormOf(tx);
  return {
    findByEmployees(employeeIds) {
      return orm()
        .select()
        .from(allowances)
        .where(anyOf(allowances.employeeId, employeeIds))
        .orderBy(allowances.leaveYearStart);
    },

    findByIds(ids) {
      return orm().select().from(allowances).where(anyOf(allowances.id, ids));
    },

    async countEmployeesWithAllowanceUntil(date) {
      const [row] = await orm()
        .select({ count: countDistinct(allowances.employeeId) })
        .from(allowances)
        .where(gte(allowances.leaveYearEnd, date));
      return row!.count;
    },

    async insert(newAllowances) {
      const inserted: Allowance[] = [];
      for (let start = 0; start < newAllowances.length; start += INSERT_BATCH_SIZE) {
        const batch = newAllowances.slice(start, start + INSERT_BATCH_SIZE);
        inserted.push(...(await orm().insert(allowances).values(batch).returning()));
      }
      return inserted;
    },

    async findEngineSums(allowanceIds) {
      const bankHolidayDate = sql<CalendarDate | null>`case when ${allowanceLedgerLines.kind} = 'bank_holiday_taken' then ${allowanceLedgerLines.effectiveDate} end`;
      const rows = await orm()
        .select({
          allowanceId: allowanceLedgerLines.allowanceId,
          kind: allowanceLedgerLines.kind,
          allowanceRuleId: allowanceLedgerLines.allowanceRuleId,
          bankHolidayDate,
          timeOffDayId: allowanceLedgerLines.timeOffDayId,
          bookedDate: sql<CalendarDate | null>`case when ${allowanceLedgerLines.kind} = 'time_off_booked' then min(${allowanceLedgerLines.effectiveDate}) end`,
          amount: sql<string>`sum(${allowanceLedgerLines.amount})`,
          lineCount: sql<number>`count(*)::int`,
        })
        .from(allowanceLedgerLines)
        .where(
          and(
            anyOf(allowanceLedgerLines.allowanceId, allowanceIds),
            ne(allowanceLedgerLines.kind, "manual_adjustment"),
            ne(allowanceLedgerLines.kind, "opening_balance"),
          ),
        )
        .groupBy(
          allowanceLedgerLines.allowanceId,
          allowanceLedgerLines.kind,
          allowanceLedgerLines.allowanceRuleId,
          bankHolidayDate,
          allowanceLedgerLines.timeOffDayId,
        );
      const sums = rows.map((row) => ({ ...row, kind: row.kind as LedgerSum["kind"] }));
      return Map.groupBy(sums, ({ allowanceId }) => allowanceId);
    },

    async findSumsByKind(allowanceIds) {
      const rows = await orm()
        .select({
          allowanceId: allowanceLedgerLines.allowanceId,
          kind: allowanceLedgerLines.kind,
          amount: sql<string>`sum(${allowanceLedgerLines.amount})`,
        })
        .from(allowanceLedgerLines)
        .where(anyOf(allowanceLedgerLines.allowanceId, allowanceIds))
        .groupBy(allowanceLedgerLines.allowanceId, allowanceLedgerLines.kind);
      const sums = rows.map((row) => ({ ...row, amount: Number(row.amount) }));
      return Map.groupBy(sums, ({ allowanceId }) => allowanceId);
    },

    async insertLines(lines) {
      let added = 0;
      for (let start = 0; start < lines.length; start += INSERT_BATCH_SIZE) {
        const batch = lines.slice(start, start + INSERT_BATCH_SIZE);
        const rows = await orm()
          .insert(allowanceLedgerLines)
          .values(
            batch.map((line) => ({
              ...line,
              unit: "days" as const,
              authorKind: "broccoli_itself",
              authorId: null,
            })),
          )
          .onConflictDoNothing({ target: allowanceLedgerLines.idempotencyKey })
          .returning({ id: allowanceLedgerLines.id });
        added += rows.length;
      }
      return added;
    },

    async findLines(allowanceIds) {
      const rows = await orm()
        .select()
        .from(allowanceLedgerLines)
        .where(anyOf(allowanceLedgerLines.allowanceId, allowanceIds));
      const lines = rows.map((row) => ({ allowanceId: row.allowanceId, ...toStoredLine(row) }));
      return Map.groupBy(lines, ({ allowanceId }) => allowanceId);
    },

    async insertAdjustment({ allowanceId, amount, effectiveDate, reason, author, requestId }) {
      const [row] = await orm()
        .insert(allowanceLedgerLines)
        .values({
          allowanceId,
          effectiveDate,
          unit: "days",
          amount,
          kind: "manual_adjustment",
          causeKind: "allowance_adjusted" satisfies StoredLedgerLine["causeKind"],
          causeRef: null,
          reason,
          authorKind: author.kind.toLowerCase(),
          authorId: author.id,
          idempotencyKey: adjustmentKey(allowanceId, requestId),
        })
        .onConflictDoNothing({ target: allowanceLedgerLines.idempotencyKey })
        .returning({ id: allowanceLedgerLines.id });
      return row?.id ?? null;
    },

    async findAdjustment({ allowanceId, requestId }) {
      const [row] = await orm()
        .select({ amount: allowanceLedgerLines.amount, reason: allowanceLedgerLines.reason })
        .from(allowanceLedgerLines)
        .where(eq(allowanceLedgerLines.idempotencyKey, adjustmentKey(allowanceId, requestId)));
      return row ?? null;
    },

    async findDeductedDays(timeOffIds) {
      if (timeOffIds.length === 0) {
        return new Map();
      }
      const sums = await orm()
        .select({
          timeOffId: timeOffDays.timeOffId,
          allowanceId: allowanceLedgerLines.allowanceId,
          amount: sql<string>`sum(${allowanceLedgerLines.amount})`,
        })
        .from(allowanceLedgerLines)
        .innerJoin(timeOffDays, eq(timeOffDays.id, allowanceLedgerLines.timeOffDayId))
        .where(anyOf(timeOffDays.timeOffId, timeOffIds))
        .groupBy(timeOffDays.timeOffId, allowanceLedgerLines.allowanceId);
      // An unlimited year books usage lines too, but grants nothing: only granted allowances deduct.
      const granted = new Set(
        (
          await orm()
            .selectDistinct({ allowanceId: allowanceLedgerLines.allowanceId })
            .from(allowanceLedgerLines)
            .where(
              and(
                anyOf(
                  allowanceLedgerLines.allowanceId,
                  sums.map(({ allowanceId }) => allowanceId),
                ),
                eq(allowanceLedgerLines.kind, "entitlement_grant"),
              ),
            )
        ).map(({ allowanceId }) => allowanceId),
      );
      const deducted = new Map<string, number>();
      for (const { timeOffId, allowanceId, amount } of sums) {
        if (granted.has(allowanceId)) {
          deducted.set(timeOffId, (deducted.get(timeOffId) ?? 0) - Number(amount) + 0);
        }
      }
      return deducted;
    },

    async findAdjustmentById(id) {
      const [row] = await orm()
        .select({
          allowanceId: allowanceLedgerLines.allowanceId,
          amount: allowanceLedgerLines.amount,
        })
        .from(allowanceLedgerLines)
        .where(
          and(
            eq(allowanceLedgerLines.id, id),
            eq(
              allowanceLedgerLines.causeKind,
              "allowance_adjusted" satisfies StoredLedgerLine["causeKind"],
            ),
          ),
        );
      return row ?? null;
    },

    async insertReversal({ allowanceId, adjustmentId, amount, effectiveDate, reason, author }) {
      const [row] = await orm()
        .insert(allowanceLedgerLines)
        .values({
          allowanceId,
          effectiveDate,
          unit: "days",
          amount,
          kind: "manual_adjustment",
          causeKind: "allowance_adjustment_reversed" satisfies StoredLedgerLine["causeKind"],
          causeRef: adjustmentId,
          reason,
          authorKind: author.kind.toLowerCase(),
          authorId: author.id,
          // One reversal per adjustment, however often it is asked for.
          idempotencyKey: `${allowanceId}:adjustment_reversed:${adjustmentId}`,
        })
        .onConflictDoNothing({ target: allowanceLedgerLines.idempotencyKey })
        .returning({ id: allowanceLedgerLines.id });
      return row?.id ?? null;
    },
  };
}

function adjustmentKey(allowanceId: string, requestId: string): string {
  return `${allowanceId}:manual_adjustment:${requestId}`;
}

function toStoredLine(row: typeof allowanceLedgerLines.$inferSelect): StoredLedgerLine {
  return {
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    effectiveDate: row.effectiveDate,
    causeKind: row.causeKind as StoredLedgerLine["causeKind"],
    causeRef: row.causeRef,
    reason: row.reason,
    author: {
      kind: row.authorKind.toUpperCase() as HistoryAuthor["kind"],
      id: row.authorId,
    },
    createdAt: row.createdAt,
  };
}

/** Rows per insert, well below Postgres's limit of 65,535 parameters. */
const INSERT_BATCH_SIZE = 1_000;
