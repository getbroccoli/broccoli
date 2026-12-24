import { dateInLondon, formatShortDay } from "@getbroccoli/sdk/dates";
import { moneyAmountText } from "@getbroccoli/sdk/money";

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

/** Where a foreign amount's rate came from. Stored the same way as the expense. */
export type ForeignRateSource = "ecb_daily" | "entered_rate" | "card_statement";

/** One expense line as the accounts file prints it. */
export interface ClaimLineRecord {
  claimId: string;
  claimTitle: string;
  employeeName: string;
  submittedOn: string;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  expenseStatus: "submitted" | "approved";
  spendDate: string;
  merchant: string | null;
  description: string | null;
  categoryName: string | null;
  ledgerCode: string | null;
  /** What the line pays, and its VAT. */
  amountMinor: bigint;
  vatMinor: bigint;
  /** The whole line as claimed, which is more when a limit cut it. */
  receiptAmountMinor: bigint;
  vatRate: VatRate;
  currency: string;
  miles: string | null;
  ratePence: number | null;
  taxableMinor: bigint;
  /** The amount as entered, when the receipt was paid in another currency. */
  originalCurrency: string | null;
  originalMinor: bigint | null;
  /** The cross rate into the company currency, and where it came from. */
  rate: string | null;
  source: ForeignRateSource | null;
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
 * fixed columns and repeat on every line. A receipt paid in another currency fills the original
 * amount, currency, rate and source. A domestic line leaves them empty.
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
  "Payment reference",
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
  "Receipt amount",
] as const;

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  payroll: "Payroll",
  other: "Other",
};

const SOURCE_LABEL: Record<ForeignRateSource, string> = {
  ecb_daily: "ECB daily",
  entered_rate: "Entered rate",
  card_statement: "Card statement",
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
  const cells = accountCells(line);
  return [
    line.claimId,
    line.claimTitle,
    line.employeeName,
    line.submittedOn,
    line.paidOn ?? "",
    line.paymentMethod ? PAYMENT_LABEL[line.paymentMethod] : "",
    line.paymentReference ?? "",
    STATUS_LABEL[line.expenseStatus],
    line.spendDate,
    line.merchant ?? "",
    line.description ?? "",
    cells.category,
    line.ledgerCode ?? "",
    cells.net,
    cells.vat,
    cells.gross,
    line.currency,
    cells.vatRate,
    cells.originalAmount,
    cells.originalCurrency,
    cells.rate,
    cells.source,
    cells.miles,
    cells.mileageRate,
    cells.taxable,
    moneyAmountText({ minor: line.receiptAmountMinor, currency: line.currency }),
    ...fieldCells(line.claimFields, fields.claim),
    ...fieldCells(line.expenseFields, fields.expense),
  ];
}

/** The accounts cells, in this file's column order. Net, VAT and gross stay in the company currency. */
function accountCells(line: ClaimLineRecord) {
  const [
    category = "",
    net = "",
    vat = "",
    gross = "",
    vatRate = "",
    originalCurrency = "",
    originalAmount = "",
    rate = "",
    source = "",
    miles = "",
    mileageRate = "",
    taxable = "",
  ] = accountsLineCells({
    categoryName: line.categoryName,
    amountMinor: line.amountMinor,
    vatMinor: line.vatMinor,
    vatRate: line.vatRate,
    currency: line.currency,
    miles: line.miles,
    ratePence: line.ratePence,
    taxableMinor: line.taxableMinor,
    originalCurrency: line.originalCurrency,
    originalMinor: line.originalMinor,
    rate: line.rate,
    source: line.source === null ? null : SOURCE_LABEL[line.source],
  });
  return {
    category,
    net,
    vat,
    gross,
    vatRate,
    originalAmount,
    originalCurrency,
    rate,
    source,
    miles,
    mileageRate,
    taxable,
  };
}

function fieldCells(
  values: Readonly<Record<string, string>>,
  fields: readonly ClaimLineField[],
): string[] {
  return fields.map(({ id }) => values[id] ?? "");
}

/** A spreadsheet runs a cell that starts like this, so an employee's text gets a leading apostrophe. */
const FORMULA_START = /^[=+\-@＝＋－＠\t\r\n]/;
/** A negative number or a phone number such as "+44 (0)20 7946 0958": digits run nothing. */
const SIGNED_NUMBER = /^[+-][\d ().]*$/;

/** RFC 4180, with a UTF-8 BOM and CRLF after every row. */
function csvText(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("")}`;
}

function csvCell(cell: string): string {
  const text = FORMULA_START.test(cell) && !SIGNED_NUMBER.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
