import { ApplicationError } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Employee } from "@getbroccoli/sdk/employees";
import { inRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { countAccountLines, expenseClaims, findAccountLines, type AccountLineRow } from "../db";
import {
  CLAIM_EXPORT_MAX_ROWS,
  CLAIM_EXPORT_TOO_MANY_ROWS,
  claimDisplayTitle,
  claimLinesFile,
  type ClaimLineFile,
  type ClaimLineRecord,
  expenseName,
  vatShare,
} from "../domain";
import { CLAIM, CLAIM_RECORD_TYPE } from "./claimRecordType";
import { claimFilterOf, type ClaimSelection } from "./claimSelection";
import type { ExpensesDependencies } from "./dependencies";

/** The accounts download: one row per line of the claims the filter shows. */
export interface ClaimLineExportService {
  /**
   * Every line of the filtered claims, as `claim-lines.csv`. FORBIDDEN unless the caller reads
   * every claim. INVALID_INPUT when the file would hold more than 10,000 lines.
   */
  exportLines(ctx: SecurityContext, selection: ClaimSelection): Promise<ClaimLineFile>;
}

/** Reads claim lines for Finance and writes the accounts file. */
export function createClaimLineExport(
  deps: Pick<ExpensesDependencies, "orm" | "logger" | "employees">,
): ClaimLineExportService {
  return {
    exportLines: (ctx, selection) => exportLines(deps, ctx, selection),
  };
}

async function exportLines(
  deps: Pick<ExpensesDependencies, "orm" | "logger" | "employees">,
  ctx: SecurityContext,
  selection: ClaimSelection,
): Promise<ClaimLineFile> {
  try {
    const file = await fileOf(deps, ctx, selection);
    deps.logger.info(
      {
        userId: ctx.user?.userId ?? null,
        recordType: CLAIM_RECORD_TYPE,
        rowCount: file.rowCount,
        outcome: "exported",
      },
      "Exported claim lines",
    );
    return file;
  } catch (error) {
    if (error instanceof ApplicationError) {
      deps.logger.warn(
        {
          userId: ctx.user?.userId ?? null,
          recordType: CLAIM_RECORD_TYPE,
          code: error.code,
          outcome: "refused",
        },
        "Refused a claim lines export",
      );
    }
    throw error;
  }
}

async function fileOf(
  deps: Pick<ExpensesDependencies, "orm" | "employees">,
  ctx: SecurityContext,
  selection: ClaimSelection,
): Promise<ClaimLineFile> {
  const scope = await ctx.recordScope(CLAIM, "read");
  if (scope !== "all") throw new ApplicationError("FORBIDDEN", "You cannot export these claims.");
  const filter = claimFilterOf(selection, inRecordScope(scope, expenseClaims.employeeId));
  const count = await countAccountLines(deps.orm, filter);
  if (count > CLAIM_EXPORT_MAX_ROWS) {
    throw new ApplicationError("INVALID_INPUT", CLAIM_EXPORT_TOO_MANY_ROWS, [
      { field: "rows", code: "too_many", message: CLAIM_EXPORT_TOO_MANY_ROWS },
    ]);
  }
  const rows = await findAccountLines(deps.orm, filter);
  const people = await deps.employees.read(ctx, [
    ...new Set(rows.map(({ employeeId }) => employeeId)),
  ]);
  // Claim and expense custom fields have no column yet, so the file has none of those columns.
  return claimLinesFile(
    rows.map((row) => lineRecord(row, people.get(row.employeeId))),
    { claim: [], expense: [] },
  );
}

function lineRecord(row: AccountLineRow, employee: Employee | undefined): ClaimLineRecord {
  return {
    claimId: row.claimId,
    claimTitle: claimDisplayTitle(row.claimTitle, row.submittedAt),
    employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "",
    submittedOn: dateInLondon(row.submittedAt),
    paidOn: row.paidOn,
    paymentMethod: row.paymentMethod,
    paymentReference: row.paymentReference,
    expenseStatus: row.expenseStatus === "approved" ? "approved" : "submitted",
    spendDate: row.spendDate,
    merchant: row.merchant,
    description: row.lineDescription ?? row.expenseDescription,
    categoryName: row.categoryName ?? expenseName(row.kind, null),
    ledgerCode: row.ledgerCode,
    amountMinor: row.paysMinor ?? row.amountMinor,
    vatMinor:
      row.paysMinor === null
        ? row.vatMinor
        : vatShare(row.vatMinor, row.amountMinor, row.paysMinor),
    receiptAmountMinor: row.amountMinor,
    vatRate: row.vatRate,
    currency: row.currency,
    miles: row.miles,
    ratePence: row.ratePence,
    taxableMinor: row.taxableMinor,
    originalCurrency: row.originalCurrency,
    originalMinor: row.originalMinor,
    rate: row.rate,
    source: row.source,
    claimFields: {},
    expenseFields: {},
  };
}
