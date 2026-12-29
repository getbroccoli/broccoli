import { moneyText } from "@getbroccoli/sdk/money";
import type { RecordExportContent, RecordExportProblem } from "@getbroccoli/sdk/records";

import { nameList } from "../nameList";
import { paidToSnapshot } from "../payment";
import { sum } from "../sum";
import { bankText } from "./bankText";
import { billNumber, type ExportClaim, type ExportPerson, personName } from "./exportClaim";

/** A UK account: a sort code of 6 digits and an account number of 8. */
export interface UkAccount {
  accountName: string;
  sortCode: string;
  accountNumber: string;
}

/** One payment as a bank file writes it, its texts already in the characters banks take. */
export interface BankPayment {
  payee: UkAccount;
  amountMinor: bigint;
  reference: string;
}

/** Everything a bank file is written from. */
export interface BankFileInput {
  payFrom: UkAccount;
  payments: readonly BankPayment[];
}

/** The account of a person a claim pays; `rollNumber` is a building society's reference for it. */
export interface PayeeAccount extends UkAccount {
  rollNumber: string | null;
}

/** What one bank takes and how its file is written. */
export interface BankFile {
  fileName: string;
  /** Most payments the bank takes in one file; none when it states no limit. */
  maxPayments?: number;
  write(input: BankFileInput): string;
}

/** What one person is paid for their claims, and where. */
interface PersonPayment {
  person: ExportPerson;
  claims: readonly ExportClaim[];
  amountMinor: bigint;
  /** Null when none is saved, undefined when the caller may not see it. */
  account: PayeeAccount | null | undefined;
}

/**
 * One payment per person, in pounds, for a bank to import. The preview shows the end of each
 * account number only; the whole ones are in the file alone.
 */
export function bankPayments(
  claims: readonly ExportClaim[],
  accounts: ReadonlyMap<string, PayeeAccount | null>,
  payFrom: UkAccount | null,
  bankFile: BankFile,
): RecordExportContent {
  const people = [...Map.groupBy(claims, ({ person }) => person.id).entries()].map(
    ([personId, own]) => ({
      person: own[0]!.person,
      claims: own,
      amountMinor: sum(own.flatMap(({ lines }) => lines.map((line) => line.amountMinor))),
      account: accounts.get(personId),
    }),
  );
  const ready = people.flatMap((payment) => bankPaymentOf(payment) ?? []);
  return {
    rows: people.map(previewRow),
    problems: [...accountProblems(people), ...fileProblems(people.length, payFrom, bankFile)],
    ...(payFrom && {
      file: { name: bankFile.fileName, text: bankFile.write({ payFrom, payments: ready }) },
      facts: [
        {
          label: "Pays from",
          text: `${payFrom.accountName} · ${paidToSnapshot(payFrom.sortCode, payFrom.accountNumber)}`,
          link: { label: "Change in settings", to: "/settings/expenses?tab=exports" },
        },
      ],
    }),
  };
}

function bankPaymentOf({ account, claims, amountMinor }: PersonPayment): BankPayment | undefined {
  const name = account && bankText(account.accountName);
  if (!name) return undefined;
  const ownReference = claims.length === 1 ? billNumber(claims[0]!.id) : "Expenses";
  return {
    payee: { ...account, accountName: name },
    amountMinor,
    reference: bankText(account.rollNumber ?? ownReference),
  };
}

function previewRow({ person, claims, amountMinor, account }: PersonPayment) {
  const [sortCode = null, accountNumber = null] = account
    ? paidToSnapshot(account.sortCode, account.accountNumber).split(" ")
    : [];
  return {
    Person: personName(person),
    "Sort code": sortCode,
    Account: accountNumber,
    Pays: claims.length === 1 ? "1 claim" : `${claims.length} claims`,
    Amount: moneyText({ minor: amountMinor, currency: "GBP" }),
  };
}

/** The people the file can't pay, each group with the claims to leave out. */
function accountProblems(people: readonly PersonPayment[]): RecordExportProblem[] {
  const problem = (
    unpaid: readonly PersonPayment[],
    sentence: (names: string, many: boolean) => string,
  ): RecordExportProblem[] => {
    if (unpaid.length === 0) return [];
    const names = nameList(
      unpaid.map(({ person }) => personName(person)),
      "conjunction",
    );
    return [
      {
        message: sentence(names, unpaid.length > 1),
        recordIds: unpaid.flatMap(({ claims }) => claims.map(({ id }) => id)),
        blocks: true,
      },
    ];
  };
  return [
    ...problem(
      people.filter(({ account }) => account === null),
      (names, many) =>
        `${names} ${many ? "have" : "has"} no bank details. Ask them to add an account, or leave their ${many ? "claims" : "claim"} out of this file.`,
    ),
    ...problem(
      people.filter(({ account }) => account === undefined),
      (names) =>
        `You can’t see the bank details of ${names}. Ask an admin for access, or leave them out of this file.`,
    ),
    ...problem(
      people.filter(({ account }) => account && !bankText(account.accountName)),
      (names) =>
        `Banks take account names in English letters only. Ask ${names} to change theirs, or leave them out of this file.`,
    ),
  ];
}

/** Why no payment at all can go out in this file. */
function fileProblems(
  count: number,
  payFrom: UkAccount | null,
  { maxPayments = Infinity }: BankFile,
): RecordExportProblem[] {
  const messages = [
    ...(payFrom ? [] : ["Add the account you pay from in Settings › Expenses › Exports."]),
    ...(count > maxPayments
      ? [
          `The bank takes up to ${maxPayments.toLocaleString("en-GB")} payments in one file, and this has ${count.toLocaleString("en-GB")}. Choose fewer claims.`,
        ]
      : []),
  ];
  return messages.map((message) => ({ message, blocks: true }));
}
