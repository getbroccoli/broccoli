import { weekdayDay } from "@getbroccoli/web-sdk/format";

/** A saved sort code and account number as Finance reads them, such as "20-15-75 · 31261234". */
export function shownBankAccount(sortCode: string, accountNumber: string): string {
  const digits = sortCode.replaceAll(/\D/g, "");
  const formatted =
    digits.length === 6
      ? `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`
      : sortCode;
  return `${formatted} · ${accountNumber}`;
}

/** Bank transfer, Payroll or Other, as the payment dialog and the Paid column say it. */
export function paymentMethodLabel(method: string): string {
  if (method === "BANK_TRANSFER") return "Bank transfer";
  if (method === "PAYROLL") return "Payroll";
  return "Other";
}

/** A paid claim's day and method, such as "Sat 12 Dec · Bank transfer". */
export function paidSummary(paidOn: string, method: string): string {
  return `${weekdayDay(paidOn)} · ${paymentMethodLabel(method)}`;
}
