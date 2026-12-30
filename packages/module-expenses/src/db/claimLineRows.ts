import { asc, desc, eq, type Orm, ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import { claimWhere, type ClaimFilter } from "./claimFilter";
import { expenseCategories } from "./expenseCategoriesTable";
import { expenseClaims } from "./expenseClaimsTable";
import { expenseLines } from "./expenseLinesTable";
import { type ExpenseKind, expenses } from "./expensesTable";
import type { ExpenseStatus, PaymentMethod } from "./statuses";
import type { ForeignRateSource, VatRate } from "../domain";

/** One line still in a claim, with the claim, expense and category the accounts file needs. */
export interface AccountLineRow {
  claimId: string;
  claimTitle: string | null;
  submittedAt: Date;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  employeeId: string;
  expenseStatus: ExpenseStatus;
  kind: ExpenseKind;
  spendDate: string;
  merchant: string | null;
  expenseDescription: string | null;
  lineDescription: string | null;
  categoryName: string | null;
  ledgerCode: string | null;
  amountMinor: bigint;
  /** What the line pays when a limit cut it, else null. */
  paysMinor: bigint | null;
  vatMinor: bigint;
  vatRate: VatRate;
  currency: string;
  miles: string | null;
  ratePence: number | null;
  taxableMinor: bigint;
  originalMinor: bigint | null;
  originalCurrency: string | null;
  /** The expense's cross rate into the company currency, repeated on each of its lines. */
  rate: string | null;
  source: ForeignRateSource | null;
}

/** How many lines the filter's claims still hold. Rejected expenses are already off the claim. */
export async function countAccountLines(db: Orm | Tx, filter: ClaimFilter): Promise<number> {
  const [row] = await ormOf(db)
    .select({ count: sql<number>`count(*)::int` })
    .from(expenseClaims)
    .innerJoin(expenses, eq(expenses.claimId, expenseClaims.id))
    .innerJoin(expenseLines, eq(expenseLines.expenseId, expenses.id))
    .where(claimWhere(filter));
  return row?.count ?? 0;
}

/** What each exported line reads. */
const LINE_COLUMNS = {
  claimId: expenseClaims.id,
  claimTitle: expenseClaims.title,
  submittedAt: expenseClaims.submittedAt,
  paidOn: expenseClaims.paidOn,
  paymentMethod: expenseClaims.paymentMethod,
  paymentReference: expenseClaims.paymentReference,
  employeeId: expenseClaims.employeeId,
  expenseStatus: expenses.status,
  kind: expenses.kind,
  spendDate: expenses.spendDate,
  merchant: expenses.merchant,
  expenseDescription: expenses.description,
  lineDescription: expenseLines.description,
  categoryName: expenseCategories.name,
  ledgerCode: expenseCategories.ledgerCode,
  amountMinor: expenseLines.amountMinor,
  paysMinor: expenseLines.paysMinor,
  vatMinor: expenseLines.vatMinor,
  vatRate: expenseLines.vatRate,
  currency: expenses.totalCurrency,
  miles: expenseLines.miles,
  ratePence: expenseLines.ratePence,
  taxableMinor: expenseLines.taxableMinor,
  originalMinor: expenseLines.originalMinor,
  originalCurrency: expenseLines.originalCurrency,
  rate: expenses.foreignRate,
  source: expenses.foreignSource,
};

/**
 * The filter's lines, newest claim first, then spend date, expense and line position.
 * One query (the names are read separately).
 */
export async function findAccountLines(
  db: Orm | Tx,
  filter: ClaimFilter,
): Promise<AccountLineRow[]> {
  const rows = await ormOf(db)
    .select(LINE_COLUMNS)
    .from(expenseClaims)
    .innerJoin(expenses, eq(expenses.claimId, expenseClaims.id))
    .innerJoin(expenseLines, eq(expenseLines.expenseId, expenses.id))
    .leftJoin(expenseCategories, eq(expenseCategories.id, expenseLines.categoryId))
    .where(claimWhere(filter))
    .orderBy(
      desc(expenseClaims.submittedAt),
      asc(expenseClaims.id),
      asc(expenses.spendDate),
      asc(expenses.id),
      asc(expenseLines.position),
    );
  return rows.map((row) => {
    const { spendDate, amountMinor } = row;
    if (spendDate === null) throw new Error("A claimed expense has no spend date.");
    if (amountMinor === null) throw new Error("A claimed line has no amount.");
    return { ...row, spendDate, amountMinor };
  });
}
