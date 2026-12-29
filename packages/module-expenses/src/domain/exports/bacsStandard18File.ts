import { createHash } from "node:crypto";

import { addDays, type CalendarDate, daysBetween } from "@getbroccoli/sdk/dates";

import { totalOf } from "./bankFiles";
import type { BankFile, BankFileInput } from "./bankPayments";
import { BANK_TEXT_LENGTH, bankText } from "./bankText";

/** Who sends the file: a company with a Bacs Service User Number, or an HSBC customer without one. */
export type Standard18Sender = { serviceUserNumber: string } | "HSBC";

const LABEL_LENGTH = 80;
const PAYMENT_LENGTH = 100;

/** Bacs itself, as the party the file is for. */
const RECEIVING_PARTY = "999999";

/**
 * Bacs Standard 18: labels of 80 characters around payments of 100, each field at its own place,
 * then the contra record that takes the total from the company's account.
 */
export function bacsStandard18File(
  sender: Standard18Sender,
  processingDay: CalendarDate,
  today: CalendarDate,
): BankFile {
  return {
    fileName: sender === "HSBC" ? "hsbc-bacs-payments.txt" : "bacs-standard-18.txt",
    write: (input) => {
      const labels = labelsOf(sender, serialOf(input, processingDay), processingDay, today);
      return [
        ...labels.before,
        ...paymentRecords(input),
        contraRecord(input),
        ...labels.after,
        totalsLabel(input),
      ]
        .map((line) => `${line}\r\n`)
        .join("");
    },
  };
}

/** The labels around the payments, which name the sender, the serial and the days. */
function labelsOf(
  sender: Standard18Sender,
  serial: string,
  processingDay: CalendarDate,
  today: CalendarDate,
): { before: string[]; after: string[] } {
  const user = userNumberOf(sender);
  const file = [
    ["A", 1],
    [user, 6],
    ["S", 1],
    ["", 3],
    [user, 6],
    [serial, 6],
    ["00010001", 8],
    ["", 6],
    [bacsDay(today), 6],
    [bacsDay(addDays(processingDay, 1)), 6],
    ["", 1],
    ["000000", 6],
  ] as const;
  const format = [
    ["F0200000100", 46],
    ["00", 2],
  ] as const;
  return {
    before: [
      volumeLabel(sender, serial),
      fixed(LABEL_LENGTH, [["HDR1", 4], ...file]),
      fixed(LABEL_LENGTH, [["HDR2", 4], ...format]),
      fixed(LABEL_LENGTH, [
        ["UHL1", 4],
        [bacsDay(processingDay), 6],
        [RECEIVING_PARTY, 10],
        ["00000000", 8],
        ["1 DAILY", 9],
        ["001", 3],
      ]),
    ],
    after: [
      fixed(LABEL_LENGTH, [["EOF1", 4], ...file]),
      fixed(LABEL_LENGTH, [["EOF2", 4], ...format]),
    ],
  };
}

function volumeLabel(sender: Standard18Sender, serial: string): string {
  return fixed(LABEL_LENGTH, [
    ["VOL1", 4],
    [serial, 6],
    ["", 21],
    [sender === "HSBC" ? "HSBC" : "", 10],
    [userNumberOf(sender), 6],
    ["", 32],
    ["1", 1],
  ]);
}

function userNumberOf(sender: Standard18Sender): string {
  return sender === "HSBC" ? "" : sender.serviceUserNumber;
}

function paymentRecords({ payFrom, payments }: BankFileInput): string[] {
  return payments.map(({ payee, amountMinor, reference }) =>
    fixed(PAYMENT_LENGTH, [
      [payee.sortCode, 6],
      [payee.accountNumber, 8],
      ["099", 3],
      [payFrom.sortCode, 6],
      [payFrom.accountNumber, 8],
      ["", 4],
      [String(amountMinor).padStart(11, "0"), 11],
      [bankText(payFrom.accountName), BANK_TEXT_LENGTH],
      [reference, BANK_TEXT_LENGTH],
      [payee.accountName, BANK_TEXT_LENGTH],
    ]),
  );
}

/** Takes the total from the company's account, so credits and debits come to the same. */
function contraRecord({ payFrom, payments }: BankFileInput): string {
  return fixed(PAYMENT_LENGTH, [
    [payFrom.sortCode, 6],
    [payFrom.accountNumber, 8],
    ["017", 3],
    [payFrom.sortCode, 6],
    [payFrom.accountNumber, 8],
    ["", 4],
    [String(totalOf(payments)).padStart(11, "0"), 11],
    ["EXPENSES", BANK_TEXT_LENGTH],
    ["CONTRA", BANK_TEXT_LENGTH],
    [bankText(payFrom.accountName), BANK_TEXT_LENGTH],
  ]);
}

function totalsLabel({ payments }: BankFileInput): string {
  const total = String(totalOf(payments)).padStart(13, "0");
  return fixed(LABEL_LENGTH, [
    ["UTL1", 4],
    [total, 13],
    [total, 13],
    ["0000001", 7],
    [String(payments.length).padStart(7, "0"), 7],
  ]);
}

/**
 * Six characters that stay the same for the same payments on the same day, as Bacs refuses a
 * serial it saw in the last three months: a file uploaded twice pays once.
 */
function serialOf({ payFrom, payments }: BankFileInput, processingDay: CalendarDate): string {
  const content = [
    processingDay,
    payFrom.sortCode,
    payFrom.accountNumber,
    ...payments
      .map((p) => `${p.payee.sortCode}${p.payee.accountNumber} ${p.amountMinor} ${p.reference}`)
      .toSorted(),
  ].join("\n");
  const digest = createHash("sha256").update(content).digest("hex");
  return BigInt(`0x${digest}`).toString(36).slice(-6).toUpperCase();
}

/** A day as Bacs writes it: a space, the year's last two digits and the day of that year. */
function bacsDay(date: CalendarDate): string {
  const year = date.slice(0, 4);
  const day = daysBetween(`${year}-01-01` as CalendarDate, date) + 1;
  return ` ${year.slice(2)}${String(day).padStart(3, "0")}`;
}

/** The fields side by side, each filled with spaces to its length; one that is too long throws. */
function fixed(length: number, fields: readonly (readonly [text: string, length: number])[]) {
  const cells = fields.map(([text, size]) => {
    if (text.length > size) throw new Error(`A bank file field of ${size} characters is too long.`);
    return text.padEnd(size);
  });
  return cells.join("").padEnd(length);
}
