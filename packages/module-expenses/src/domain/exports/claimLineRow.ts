import { moneyAmountText } from "@getbroccoli/sdk/money";

import type { VatRate } from "../expenseLines";
import type { ForeignRateSource } from "../foreignAmount";
import type { PaymentMethod } from "../payment";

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
}

/**
 * One row of the accounts CSV, by header. A receipt paid in another currency fills the original
 * amount, currency, rate and source. A domestic line leaves them empty.
 */
export function claimLineRow(line: ClaimLineRecord): Record<string, string> {
  const money = (minor: bigint) => moneyAmountText({ minor, currency: line.currency });
  return {
    "Claim id": line.claimId,
    Claim: line.claimTitle,
    Employee: line.employeeName,
    Submitted: line.submittedOn,
    "Paid date": line.paidOn ?? "",
    "Payment method": line.paymentMethod ? PAYMENT_LABEL[line.paymentMethod] : "",
    "Payment reference": line.paymentReference ?? "",
    "Expense status": STATUS_LABEL[line.expenseStatus],
    "Spend date": line.spendDate,
    Merchant: line.merchant ?? "",
    Description: line.description ?? "",
    Category: line.categoryName ?? "",
    "Ledger code": line.ledgerCode ?? "",
    Net: money(line.amountMinor - line.vatMinor),
    VAT: money(line.vatMinor),
    Gross: money(line.amountMinor),
    Currency: line.currency,
    "VAT rate": VAT_RATE_LABEL[line.vatRate],
    "Original amount": originalAmount(line),
    "Original currency": line.originalCurrency ?? "",
    Rate: line.rate ?? "",
    "Rate source": line.source ? SOURCE_LABEL[line.source] : "",
    Miles: line.miles ?? "",
    "Mileage rate": line.ratePence === null ? "" : String(line.ratePence),
    "Taxable excess": money(line.taxableMinor),
    "Receipt amount": money(line.receiptAmountMinor),
  };
}

function originalAmount({ originalMinor, originalCurrency }: ClaimLineRecord): string {
  if (originalMinor === null || originalCurrency === null) return "";
  return moneyAmountText({ minor: originalMinor, currency: originalCurrency });
}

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

const VAT_RATE_LABEL: Record<VatRate, string> = {
  standard_20: "20",
  reduced_5: "5",
  zero_rated: "0",
  no_vat: "",
};
