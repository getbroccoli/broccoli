import { parseUuid } from "@getbroccoli/sdk";
import { inRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  type AccountLineRow,
  expenseClaims,
  findAccountLines,
  settingsRepository,
  type StoredExportSettings,
} from "../../db";
import { type ClaimLine, kindName, linePays, linePaysVat } from "../../domain";
import { CLAIM } from "../claimRecordType";
import type { ExpensesDependencies } from "../dependencies";

/** What Expenses offers the modules that depend on it, such as one that adds an export format. */
export interface ExpensesHandle {
  /**
   * Every line of these claims the caller may read, by claim, spend date and position, with the
   * amount it pays. A claim they may not read is left out, and so is an expense sent back from one.
   */
  readClaimLines(ctx: SecurityContext, claimIds: readonly string[]): Promise<ClaimLine[]>;
}

export function createExpensesHandle({ orm }: Pick<ExpensesDependencies, "orm">): ExpensesHandle {
  return {
    async readClaimLines(ctx, claimIds) {
      const scope = await ctx.recordScope(CLAIM, "read");
      const [rows, settings] = await Promise.all([
        findAccountLines(orm, {
          readable: inRecordScope(scope, expenseClaims.employeeId),
          claimIds: claimIds.flatMap((id) => parseUuid(id) ?? []),
        }),
        settingsRepository(orm).readExports(),
      ]);
      return rows.map((row) => claimLineOf(row, settings));
    },
  };
}

function claimLineOf(row: AccountLineRow, settings: StoredExportSettings): ClaimLine {
  const ledgerCodes = {
    receipt: row.ledgerCode,
    mileage: settings.mileageLedgerCode,
    per_diem: settings.perDiemLedgerCode,
  };
  return {
    claimId: row.claimId,
    employeeId: row.employeeId,
    approved: row.expenseStatus === "approved",
    spendDate: row.spendDate,
    merchant: row.merchant,
    description: row.lineDescription ?? row.expenseDescription,
    kind: row.kind,
    categoryName: row.categoryName ?? kindName(row.kind),
    ledgerCode: ledgerCodes[row.kind],
    currency: row.currency,
    amountMinor: linePays(row),
    vatMinor: linePaysVat(row),
    vatRate: row.vatRate,
    taxableMinor: row.taxableMinor,
  };
}
