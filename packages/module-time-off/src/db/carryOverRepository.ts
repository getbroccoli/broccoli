import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { and, anyOf, eq, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import type { HistoryAuthor } from "@getbroccoli/sdk/records";

import { allowanceLedgerLines } from "./allowanceLedgerLinesTable";
import { allowances } from "./allowancesTable";

/** The days carried into an allowance once they are fixed: carried at year end, or set by an admin. */
export interface FixedCarryOver {
  /** The days carried in, before any expired. */
  days: number;
  /** The date of the latest opening balance; null when none was set. */
  openedOn: CalendarDate | null;
  /** Whether an admin set them or an opening balance, rather than the year end. */
  setByAdmin: boolean;
}

/** A total an admin sets, as the line that brings the ledger to it. */
export interface SetByAdminLine {
  allowanceId: string;
  kind: "carried_over" | "opening_balance";
  causeKind: "carried_over_days_set" | "opening_balance_set";
  /** The last day to use the carried days, or the opening balance's date; null when there is none. */
  causeRef: CalendarDate | null;
  /** The difference to the total, as decimal text; 0 when only its date or reason is new. */
  amount: string;
  effectiveDate: CalendarDate;
  reason: string;
  author: HistoryAuthor;
}

/** What an admin asked for, so that a repeated request is recognised. */
export interface AdminRequest {
  requestId: string;
  /** The days the admin entered. */
  days: number;
}

/** Days carried into an allowance and opening balances, inside a transaction. */
export interface CarryOverRepository {
  /** By allowance id; allowances whose carried days are not fixed yet are absent. */
  findFixed(allowanceIds: readonly string[]): Promise<Map<string, FixedCarryOver>>;
  /** Sets the last day to use the carried days; null when they do not expire. */
  setExpiry(allowanceIds: readonly string[], expiresOn: CalendarDate | null): Promise<void>;
  insertSetByAdmin(line: SetByAdminLine, request: AdminRequest): Promise<string>;
  /** What a request set before under this cause; null when it is new. */
  findRequest(
    line: Pick<SetByAdminLine, "allowanceId" | "causeKind">,
    requestId: string,
  ): Promise<{ days: number; causeRef: string | null; reason: string | null } | null>;
}

export function carryOverRepository(tx: Tx): CarryOverRepository {
  const orm = () => ormOf(tx);
  return {
    async findFixed(allowanceIds) {
      const { kind, amount, causeKind, effectiveDate, createdAt } = allowanceLedgerLines;
      const rows = await orm()
        .select({
          allowanceId: allowanceLedgerLines.allowanceId,
          days: sql<string>`coalesce(sum(${amount}) filter (where ${kind} = 'carried_over'), 0)`,
          openedOn: sql<CalendarDate | null>`(array_agg(${effectiveDate}::text order by ${createdAt} desc) filter (where ${kind} = 'opening_balance'))[1]`,
          setByAdmin: sql<boolean>`bool_or(${causeKind} <> 'days_carried_over')`,
        })
        .from(allowanceLedgerLines)
        .where(
          and(
            anyOf(allowanceLedgerLines.allowanceId, allowanceIds),
            anyOf(kind, ["carried_over", "opening_balance"]),
          ),
        )
        .groupBy(allowanceLedgerLines.allowanceId);
      return new Map(
        rows.map(({ allowanceId, days, openedOn, setByAdmin }) => [
          allowanceId,
          { days: Number(days), openedOn, setByAdmin },
        ]),
      );
    },

    async setExpiry(allowanceIds, expiresOn) {
      await orm()
        .update(allowances)
        .set({ carryOverExpiresOn: expiresOn })
        .where(anyOf(allowances.id, allowanceIds));
    },

    async insertSetByAdmin({ author, ...line }, request) {
      const [row] = await orm()
        .insert(allowanceLedgerLines)
        .values({
          ...line,
          unit: "days",
          authorKind: author.kind.toLowerCase(),
          authorId: author.id,
          idempotencyKey: `${requestKeyPrefix(line, request.requestId)}${request.days}:${line.kind}`,
        })
        .returning({ id: allowanceLedgerLines.id });
      return row!.id;
    },

    async findRequest(line, requestId) {
      const prefix = requestKeyPrefix(line, requestId);
      const [row] = await orm()
        .select({
          idempotencyKey: allowanceLedgerLines.idempotencyKey,
          causeRef: allowanceLedgerLines.causeRef,
          reason: allowanceLedgerLines.reason,
        })
        .from(allowanceLedgerLines)
        .where(
          and(
            eq(allowanceLedgerLines.allowanceId, line.allowanceId),
            sql`starts_with(${allowanceLedgerLines.idempotencyKey}, ${prefix})`,
          ),
        );
      return row
        ? {
            days: Number(row.idempotencyKey.slice(prefix.length).split(":")[0]),
            causeRef: row.causeRef,
            reason: row.reason,
          }
        : null;
    },
  };
}

function requestKeyPrefix(
  { allowanceId, causeKind }: Pick<SetByAdminLine, "allowanceId" | "causeKind">,
  requestId: string,
): string {
  return `${allowanceId}:${causeKind}:${requestId}:`;
}
