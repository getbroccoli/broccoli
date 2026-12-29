import { moneyAmountText } from "@getbroccoli/sdk/money";

import { sum } from "../sum";
import type { BankFile, BankPayment } from "./bankPayments";
import { dayFirst } from "./bills";

/** What a company's own statement shows for the payments. */
const OWN_REFERENCE = "EXPENSES";

/** Fields the bank's file has per row, three for templates and 82 for the payment. */
const NATWEST_FIELDS = 85;

/** Bankline's list of Faster Payments, for NatWest and RBS: one debit row, then one per payee. */
export function natWestFile(paymentDate: string): BankFile {
  return {
    fileName: "natwest-rbs-payments.csv",
    write: ({ payFrom, payments }) =>
      linesOf([
        natWestRow({
          1: "08",
          6: OWN_REFERENCE,
          10: `${payFrom.sortCode}${payFrom.accountNumber}`,
          16: dayFirst(paymentDate, ""),
          34: OWN_REFERENCE,
        }),
        ...payments.map(({ payee, amountMinor, reference }) =>
          natWestRow({
            1: "09",
            13: "GBP",
            14: pounds(amountMinor),
            22: payee.sortCode,
            28: payee.accountNumber,
            30: payee.accountName,
            34: reference,
          }),
        ),
      ]),
  };
}

/** A row by Bankline's own field numbers, T001 to T082, which follow the three template fields. */
function natWestRow(fields: Readonly<Record<number, string>>): string[] {
  return Array.from({ length: NATWEST_FIELDS }, (_, index) => fields[index - 2] ?? "");
}

/** Santander Connect's single Bacs payments; the money arrives two working days after the date. */
export function santanderFile(paymentDate: string, today: string): BankFile {
  return {
    fileName: "santander-payments.csv",
    maxPayments: 9_999,
    write: ({ payFrom, payments }) =>
      linesOf([
        ["PAYMENT", "HEADER", dayFirst(today, ""), OWN_REFERENCE, "1"],
        ...payments.map(({ payee, amountMinor, reference }) => [
          "PAYMENT",
          "BACS",
          `${payFrom.sortCode}${payFrom.accountNumber}`,
          payee.accountName,
          payee.sortCode,
          payee.accountNumber,
          pounds(amountMinor),
          dayFirst(paymentDate, ""),
          reference,
          "",
        ]),
        ["PAYMENT", "TRAILER", String(totalOf(payments)).padStart(15, "0"), `${payments.length}`],
      ]),
  };
}

/** Metro Bank's bulk payments, which hold no date: the bank asks for it on upload. */
export const METRO_FILE: BankFile = {
  fileName: "metro-payments.csv",
  maxPayments: 1_000,
  write: ({ payments }) =>
    linesOf(
      payments.map(({ payee, amountMinor, reference }) => [
        payee.sortCode,
        withoutAmpersand(payee.accountName),
        payee.accountNumber,
        pounds(amountMinor),
        withoutAmpersand(reference),
        "99",
      ]),
    ),
};

/** What the payments come to, in pence. */
export function totalOf(payments: readonly BankPayment[]): bigint {
  return sum(payments.map(({ amountMinor }) => amountMinor));
}

/** Text as Metro Bank takes it: it refuses the & other banks take. */
function withoutAmpersand(text: string): string {
  return text.replace(/ *& */g, " ").trim();
}

function pounds(minor: bigint): string {
  return moneyAmountText({ minor, currency: "GBP" });
}

/** Comma-separated lines; no cell needs quoting, as `bankText` leaves no comma or quote. */
function linesOf(rows: readonly (readonly string[])[]): string {
  return rows.map((cells) => `${cells.join(",")}\r\n`).join("");
}
