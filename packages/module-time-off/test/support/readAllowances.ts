import { asc, eq, type Orm } from "@getbroccoli/sdk/db";

import {
  allowanceLedgerLines,
  allowances,
  timeOffAllowanceRules,
  timeOffTypes,
} from "../../src/db";

/** An employee's allowances, oldest first, each with its lines in the order they were appended (with their rule's kind) and their sum. */
export async function readAllowances(orm: Orm, employeeId: string) {
  const rows = await orm
    .select({ allowance: allowances, typeKey: timeOffTypes.typeKey })
    .from(allowances)
    .innerJoin(timeOffTypes, eq(timeOffTypes.id, allowances.timeOffTypeId))
    .where(eq(allowances.employeeId, employeeId))
    .orderBy(asc(allowances.leaveYearStart));
  return Promise.all(
    rows.map(async ({ allowance, typeKey }) => {
      const lines = await orm
        .select({
          kind: allowanceLedgerLines.kind,
          rule: timeOffAllowanceRules.kind,
          amount: allowanceLedgerLines.amount,
          effectiveDate: allowanceLedgerLines.effectiveDate,
          causeKind: allowanceLedgerLines.causeKind,
          causeRef: allowanceLedgerLines.causeRef,
        })
        .from(allowanceLedgerLines)
        .leftJoin(
          timeOffAllowanceRules,
          eq(timeOffAllowanceRules.id, allowanceLedgerLines.allowanceRuleId),
        )
        .where(eq(allowanceLedgerLines.allowanceId, allowance.id))
        // uuidv7 ids sort in insertion order.
        .orderBy(asc(allowanceLedgerLines.id));
      const parsed = lines.map((line) => ({ ...line, amount: Number(line.amount) }));
      return {
        typeKey,
        leaveYearStart: allowance.leaveYearStart,
        leaveYearEnd: allowance.leaveYearEnd,
        total: Math.round(parsed.reduce((sum, { amount }) => sum + amount, 0) * 1e6) / 1e6,
        lines: parsed,
      };
    }),
  );
}

/** A ledger line as `readAllowances` returns it. */
export type AllowanceLine = Awaited<ReturnType<typeof readAllowances>>[number]["lines"][number];
