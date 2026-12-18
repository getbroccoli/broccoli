import { dateInLondon, formatShortDay } from "@getbroccoli/sdk/dates";

import { accountsLineCells, type VatRate } from "./expenseLines";
import type { PaymentMethod } from "./payment";

/** One accounts file: every line of the claims Finance asked for. */
export interface ClaimLineFile {
  name: string;
  text: string;
  rowCount: number;
}

/** A custom field column. Values are already text; an absent value is an empty cell. */
export interface ClaimLineField {
  id: string;
  label: string;
}

/** One expense line as the accounts file prints it. */
export interface ClaimLineRecord {
  claimId: string;
  claimTitle: string;
  employeeName: string;
  submittedOn: string;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  expenseStatus: "submitted" | "approved";
  spendDate: string;
  merchant: string | null;
  description: string | null;
  categoryName: string | null;
  ledgerCode: string | null;
  amountMinor: bigint;
  vatMinor: bigint;
  vatRate: VatRate;
  currency: string;
  miles: string | null;
  ratePence: number | null;
  taxableMinor: bigint;
  claimFields: Readonly<Record<string, string>>;
  expenseFields: Readonly<Record<string, string>>;
}

/** The most data rows one export holds. A larger file is refused rather than cut. */
export const CLAIM_EXPORT_MAX_ROWS = 10_000;

/** The sentence a refused over-cap export answers with, the same one core uses. */
export const CLAIM_EXPORT_TOO_MANY_ROWS =
  "This export has more than 10,000 rows. Narrow the filters and try again.";

const FILE_NAME = "claim-lines.csv";

/**
 * The accounts CSV for these lines. Claim custom fields, then expense custom fields, follow the
 * fixed columns and repeat on every line. Original-currency columns stay empty: foreign spend is
 * not stored.
 */
export function claimLinesFile(
  lines: readonly ClaimLineRecord[],
  fields: { claim: readonly ClaimLineField[]; expense: readonly ClaimLineField[] },
): ClaimLineFile {
  return {
    name: FILE_NAME,
    text: csvText([headers(fields), ...lines.map((line) => lineCells(line, fields))]),
    rowCount: lines.length,
  };
}

/** The claim's title, or the screen's "Claim of {day}" when it has none. */
export function claimDisplayTitle(title: string | null, submittedAt: Date): string {
  const named = title?.trim();
  if (named) return named;
  return `Claim of ${formatShortDay(dateInLondon(submittedAt))}`;
}

const FIXED_HEADERS = [
  "Claim id",
  "Claim",
  "Employee",
  "Submitted",
  "Paid date",
  "Payment method",
  "Expense status",
  "Spend date",
  "Merchant",
  "Description",
  "Category",
  "Ledger code",
  "Net",
  "VAT",
  "Gross",
  "Currency",
  "VAT rate",
  "Original amount",
  "Original currency",
  "Rate",
  "Rate source",
  "Miles",
  "Mileage rate",
  "Taxable excess",
] as const;

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  payroll: "Payroll",
  other: "Other",
};

const STATUS_LABEL = { submitted: "Submitted", approved: "Approved" } as const;

function headers(fields: {
  claim: readonly ClaimLineField[];
  expense: readonly ClaimLineField[];
}): string[] {
  return [
    ...FIXED_HEADERS,
    ...fields.claim.map(({ label }) => label),
    ...fields.expense.map(({ label }) => label),
  ];
}

function lineCells(
  line: ClaimLineRecord,
  fields: { claim: readonly ClaimLineField[]; expense: readonly ClaimLineField[] },
): string[] {
  const [category, net, vat, gross, vatRate, miles, rate, taxable] = accountsLineCells(line);
  return [
    line.claimId,
    line.claimTitle,
    line.employeeName,
    line.submittedOn,
    line.paidOn ?? "",
    line.paymentMethod ? PAYMENT_LABEL[line.paymentMethod] : "",
    STATUS_LABEL[line.expenseStatus],
    line.spendDate,
    line.merchant ?? "",
    line.description ?? "",
    category ?? "",
    line.ledgerCode ?? "",
    net ?? "",
    vat ?? "",
    gross ?? "",
    line.currency,
    vatRate ?? "",
    // Foreign spend is not stored, so these four stay empty.
    "",
    "",
    "",
    "",
    miles ?? "",
    rate ?? "",
    taxable ?? "",
    ...fieldCells(line.claimFields, fields.claim),
    ...fieldCells(line.expenseFields, fields.expense),
  ];
}

function fieldCells(
  values: Readonly<Record<string, string>>,
  fields: readonly ClaimLineField[],
): string[] {
  return fields.map(({ id }) => values[id] ?? "");
}

/** RFC 4180, with a UTF-8 BOM and CRLF after every row, matching core's record export. */
function csvText(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("")}`;
}

function csvCell(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}
