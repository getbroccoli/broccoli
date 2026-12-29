import type { PaymentMethod } from "../domain";

const METHOD_TEXT: Record<PaymentMethod, string> = {
  bank_transfer: " by bank transfer",
  payroll: " through payroll",
  other: "",
};

/** How a payment method ends "paid on 16 Dec 2026" in an email; nothing for another method. */
export function methodText(method: PaymentMethod): string {
  return METHOD_TEXT[method];
}

/** A claim's title, or a plain label when it has none. */
export function claimLabel(title: string | null): string {
  return title ?? "Expense claim";
}
