import { dayMonthYear } from "@getbroccoli/web-sdk/format";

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

/**
 * A paid claim's day, method and reference, such as "18 Dec 2026 · Bank transfer · ACME-EXP-18DEC".
 * A blank reference is left out.
 */
export function paidSummary(paidOn: string, method: string, reference?: string | null): string {
  const summary = `${dayMonthYear(paidOn)} · ${paymentMethodLabel(method)}`;
  const given = reference?.trim();
  return given ? `${summary} · ${given}` : summary;
}

/**
 * Paid on, method and reference for a paid claim's facts. Nothing until it is paid, and never the
 * paid-to account: that snapshot stays off the claim page.
 */
export function paidClaimFacts(claim: {
  status: string;
  paidOn: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
}): { paidOn: string; method: string; reference: string | null } | null {
  if (claim.status !== "PAID" || !claim.paidOn || !claim.paymentMethod) return null;
  return {
    paidOn: dayMonthYear(claim.paidOn),
    method: paymentMethodLabel(claim.paymentMethod),
    reference: claim.paymentReference?.trim() || null,
  };
}
