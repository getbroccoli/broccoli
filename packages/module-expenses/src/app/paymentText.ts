import type { PaymentMethod } from "../domain";

const METHOD_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: "Bank transfer",
  payroll: "Payroll",
  other: "Other",
};

/** How a payment method reads in an email. */
export function methodLabel(method: PaymentMethod): string {
  return METHOD_LABEL[method];
}

/** A claim's title, or a plain label when it has none. */
export function claimLabel(title: string | null): string {
  return title ?? "Expense claim";
}
