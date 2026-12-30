import { parseUuid } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { RecordExportRegistration } from "@getbroccoli/sdk/records";
import { inRecordScope } from "@getbroccoli/sdk/security";

import { type AccountLineRow, expenseClaims, findAccountLines } from "../../db";
import {
  claimDisplayTitle,
  claimLineRow,
  type ClaimLineRecord,
  kindName,
  linePays,
  linePaysVat,
} from "../../domain";
import { CLAIM } from "../claimRecordType";
import type { ExpensesDependencies } from "../dependencies";
import { CLAIM_EXPORT } from "./claimExport";

/** Every line of the chosen claims, for accounts without an app of their own here. */
export function claimLinesExport({
  orm,
  employees,
}: Pick<ExpensesDependencies, "orm" | "employees">): RecordExportRegistration {
  return {
    ...CLAIM_EXPORT,
    label: "One row per line",
    summary: "net, VAT and gross",
    async write(ctx, claimIds) {
      const lines = await findAccountLines(orm, {
        readable: inRecordScope(await ctx.recordScope(CLAIM, "read"), expenseClaims.employeeId),
        claimIds: claimIds.flatMap((id) => parseUuid(id) ?? []),
      });
      const people = await employees.read(ctx, [...new Set(lines.map((line) => line.employeeId))]);
      return {
        rows: lines.map((line) => claimLineRow(lineRecord(line, people.get(line.employeeId)))),
      };
    },
  };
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
    categoryName: row.categoryName ?? kindName(row.kind),
    ledgerCode: row.ledgerCode,
    amountMinor: linePays(row),
    vatMinor: linePaysVat(row),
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
  };
}
