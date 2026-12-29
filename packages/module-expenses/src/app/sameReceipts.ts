import type { Employee } from "@getbroccoli/sdk/employees";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository, expenseRepository, type StoredClaim, type StoredExpense } from "../db";
import { CLAIM } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";
import { EXPENSE_RECORD_TYPE } from "./expenseRecordType";

/** Another person's claim that holds a file this expense holds too, and the sentence saying so. */
export interface SameReceipt {
  claimId: string;
  text: string;
}

/** Finds receipts that two people claimed, for those who may read both claims. */
export interface SameReceiptService {
  /**
   * By id, other people's claims with a byte-identical file on one of their expenses. An expense
   * that is in no claim, or whose claim or match the caller may not read, is left out.
   */
  readSameReceipts(
    ctx: SecurityContext,
    expenseIds: readonly string[],
  ): Promise<Map<string, SameReceipt[]>>;
}

export function createSameReceiptService({
  orm,
  records,
  employees,
}: Pick<ExpensesDependencies, "orm" | "records" | "employees">): SameReceiptService {
  return {
    async readSameReceipts(ctx, expenseIds) {
      const matches = await records.findSameFiles(ctx, EXPENSE_RECORD_TYPE, expenseIds);
      if (matches.size === 0) return new Map();
      const expenses = await expenseRepository(orm).findByIds([
        ...new Set([...matches].flatMap(([id, others]) => [id, ...others])),
      ]);
      const claimed = await readableClaims(ctx, expenses);
      const pairs = [...matches].map(([id, others]) => [id, othersClaims(id, others)] as const);
      const people = await employees.read(ctx, [
        ...new Set(pairs.flatMap(([, claims]) => claims.map(({ employeeId }) => employeeId))),
      ]);
      return new Map(
        pairs
          .filter(([, claims]) => claims.length > 0)
          .map(([id, claims]) => [id, claims.map((claim) => sameReceipt(claim, people))]),
      );

      function othersClaims(id: string, others: readonly string[]): StoredClaim[] {
        const own = claimed.get(id);
        if (!own) return [];
        const claims = others.flatMap((other) => claimed.get(other) ?? []);
        return [...new Set(claims)].filter(({ employeeId }) => employeeId !== own.employeeId);
      }
    },
  };

  /** By expense id, the claim it is in; expenses in no claim the caller may read are left out. */
  async function readableClaims(
    ctx: SecurityContext,
    expenses: readonly StoredExpense[],
  ): Promise<Map<string, StoredClaim>> {
    const scope = await ctx.recordScope(CLAIM, "read");
    const claims = await claimRepository(orm).findByIds([
      ...new Set(expenses.flatMap(({ claimId }) => claimId ?? [])),
    ]);
    const byId = new Map(
      claims
        .filter(({ employeeId }) => isInRecordScope(scope, employeeId))
        .map((claim) => [claim.id, claim]),
    );
    return new Map(
      expenses.flatMap(({ id, claimId }) => {
        const claim = claimId && byId.get(claimId);
        return claim ? [[id, claim] as const] : [];
      }),
    );
  }
}

function sameReceipt(claim: StoredClaim, people: ReadonlyMap<string, Employee>): SameReceipt {
  const person = people.get(claim.employeeId);
  const name = person ? `${person.firstName} ${person.lastName}` : "a colleague";
  return {
    claimId: claim.id,
    text: `Same receipt as ${name}’s claim${claim.title ? ` “${claim.title}”` : ""}`,
  };
}
