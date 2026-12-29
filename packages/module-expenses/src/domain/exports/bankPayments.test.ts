import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { expect, test } from "vitest";

import { bacsStandard18File } from "./bacsStandard18File";
import { METRO_FILE, natWestFile, santanderFile } from "./bankFiles";
import { type BankFile, bankPayments, type PayeeAccount } from "./bankPayments";
import { OLIVER, PRIYA, sampleClaim, sampleLine } from "./exportSamples";

const TODAY = parseCalendarDate("2026-12-18")!;
const MONDAY = parseCalendarDate("2026-12-21")!;
const PAY_FROM = { accountName: "Acme Corp", sortCode: "201575", accountNumber: "11115678" };
const OLIVERS: PayeeAccount = {
  accountName: "Oliver Bennett",
  sortCode: "404784",
  accountNumber: "22221122",
  rollNumber: null,
};
const PRIYAS: PayeeAccount = {
  accountName: "Priya Shah",
  sortCode: "070093",
  accountNumber: "33333334",
  rollNumber: "D/12345678-9",
};
const ACCOUNTS = new Map([
  [OLIVER.id, OLIVERS],
  [PRIYA.id, PRIYAS],
]);
/** Oliver is owed £46.20 on one claim, Priya £64.00 on two. */
const CLAIMS = [
  sampleClaim(),
  sampleClaim({ id: "p1", person: PRIYA, lines: [sampleLine({ amountMinor: 6000n })] }),
  sampleClaim({ id: "p2", person: PRIYA, lines: [sampleLine({ amountMinor: 400n })] }),
];

test("shows one payment per person with account numbers masked", () => {
  expect(bankPayments(CLAIMS, ACCOUNTS, PAY_FROM, METRO_FILE)).toMatchObject({
    rows: [
      {
        Person: "Oliver Bennett",
        "Sort code": "40-47-84",
        Account: "••••1122",
        Pays: "1 claim",
        Amount: "£46.20",
      },
      {
        Person: "Priya Shah",
        "Sort code": "07-00-93",
        Account: "••••3334",
        Pays: "2 claims",
        Amount: "£64.00",
      },
    ],
    facts: [
      {
        label: "Pays from",
        text: "Acme Corp · 20-15-75 ••••5678",
        link: { label: "Change in settings", to: "/settings/expenses?tab=exports" },
      },
    ],
    problems: [],
  });
});

test("writes Bankline's debit row and one credit row per person for NatWest and RBS", () => {
  const rows = linesOf(natWestFile(MONDAY));

  // The guide counts T001 to T082 after three template fields.
  const fields = rows.map((row) =>
    row.split(",").flatMap((text, index) => (text ? [[index - 2, text]] : [])),
  );
  expect(rows.map((row) => row.split(",").length)).toEqual([85, 85, 85]);
  expect(fields).toEqual([
    [
      [1, "08"],
      [6, "EXPENSES"],
      [10, "20157511115678"],
      [16, "21122026"],
      [34, "EXPENSES"],
    ],
    [
      [1, "09"],
      [13, "GBP"],
      [14, "46.20"],
      [22, "404784"],
      [28, "22221122"],
      [30, "OLIVER BENNETT"],
      [34, "7F3A21C9"],
    ],
    [
      [1, "09"],
      [13, "GBP"],
      [14, "64.00"],
      [22, "070093"],
      [28, "33333334"],
      [30, "PRIYA SHAH"],
      [34, "D/12345678-9"],
    ],
  ]);
});

test("writes Santander's header, payments and trailer", () => {
  expect(linesOf(santanderFile(MONDAY, TODAY))).toEqual([
    "PAYMENT,HEADER,18122026,EXPENSES,1",
    "PAYMENT,BACS,20157511115678,OLIVER BENNETT,404784,22221122,46.20,21122026,7F3A21C9,",
    "PAYMENT,BACS,20157511115678,PRIYA SHAH,070093,33333334,64.00,21122026,D/12345678-9,",
    "PAYMENT,TRAILER,000000000011020,2",
  ]);
});

test("replaces the & Metro Bank refuses in a name and a reference", () => {
  const account = { ...OLIVERS, accountName: "O & P Bennett", rollNumber: "A&B/1234" };
  const accounts = new Map([[OLIVER.id, account]]);

  const { file } = bankPayments([sampleClaim({ person: OLIVER })], accounts, PAY_FROM, METRO_FILE);

  expect(file!.text).toBe("404784,O P BENNETT,22221122,46.20,A B/1234,99\r\n");
});

test("writes one line per payment for Metro Bank", () => {
  expect(linesOf(METRO_FILE)).toEqual([
    "404784,OLIVER BENNETT,22221122,46.20,7F3A21C9,99",
    "070093,PRIYA SHAH,33333334,64.00,D/12345678-9,99",
  ]);
});

test("writes a Bacs Standard 18 file whose contra record takes the total", () => {
  const file = bacsStandard18File({ serviceUserNumber: "123456" }, MONDAY, TODAY);

  const lines = linesOf(file);
  const serial = lines[0]!.slice(4, 10);

  expect(serial).toMatch(/^[A-Z0-9]{6}$/);
  expect(lines).toEqual([
    `VOL1${serial}                               123456                                1`,
    `HDR1A123456S   123456${serial}00010001       26352 26356 000000                    `,
    "HDR2F0200000100                                   00                            ",
    "UHL1 26355999999    000000001 DAILY  001                                        ",
    "4047842222112209920157511115678    00000004620ACME CORP         7F3A21C9          OLIVER BENNETT    ",
    "0700933333333409920157511115678    00000006400ACME CORP         D/12345678-9      PRIYA SHAH        ",
    "2015751111567801720157511115678    00000011020EXPENSES          CONTRA            ACME CORP         ",
    `EOF1A123456S   123456${serial}00010001       26352 26356 000000                    `,
    "EOF2F0200000100                                   00                            ",
    "UTL10000000011020000000001102000000010000002                                    ",
  ]);
});

test("names HSBC in the volume label instead of a service user number", () => {
  const [volume, header] = linesOf(bacsStandard18File("HSBC", MONDAY, TODAY));

  expect(volume!.slice(31, 47)).toBe("HSBC".padEnd(16));
  expect(header!.slice(4, 21)).toBe("A      S".padEnd(17));
});

test("gives the same payments the same serial, so Bacs refuses them a second time", () => {
  const serial = (day: string) =>
    linesOf(bacsStandard18File("HSBC", parseCalendarDate(day)!, TODAY))[0]!.slice(4, 10);

  expect(serial("2026-12-21")).toBe(serial("2026-12-21"));
  expect(serial("2026-12-22")).not.toBe(serial("2026-12-21"));
});

test("stops at people it can't pay and says which claims to leave out", () => {
  const accounts = new Map([[OLIVER.id, null]]);

  const { rows, problems } = bankPayments(CLAIMS, accounts, PAY_FROM, METRO_FILE);

  expect(rows[0]).toMatchObject({ "Sort code": null, Account: null });
  expect(problems).toEqual([
    {
      message:
        "Oliver Bennett has no bank details. Ask them to add an account, or leave their claim out of this file.",
      recordIds: [CLAIMS[0]!.id],
      blocks: true,
    },
    {
      message:
        "You can’t see the bank details of Priya Shah. Ask an admin for access, or leave them out of this file.",
      recordIds: ["p1", "p2"],
      blocks: true,
    },
  ]);
});

test("stops at an account name with no letter banks take", () => {
  const accounts = new Map([...ACCOUNTS, [OLIVER.id, { ...OLIVERS, accountName: "李雷" }]]);

  expect(bankPayments(CLAIMS, accounts, PAY_FROM, METRO_FILE).problems).toEqual([
    {
      message:
        "Banks take account names in English letters only. Ask Oliver Bennett to change theirs, or leave them out of this file.",
      recordIds: [CLAIMS[0]!.id],
      blocks: true,
    },
  ]);
});

test("writes no file without an account to pay from", () => {
  const content = bankPayments(CLAIMS, ACCOUNTS, null, METRO_FILE);

  expect(content.file).toBeUndefined();
  expect(content.problems).toEqual([
    { message: "Add the account you pay from in Settings › Expenses › Exports.", blocks: true },
  ]);
});

test("stops at more payments than the bank takes in one file", () => {
  const { problems } = bankPayments(CLAIMS, ACCOUNTS, PAY_FROM, { ...METRO_FILE, maxPayments: 1 });

  expect(problems).toEqual([
    {
      message: "The bank takes up to 1 payments in one file, and this has 2. Choose fewer claims.",
      blocks: true,
    },
  ]);
});

/** The lines of the whole file that pays Oliver and Priya. */
function linesOf(bankFile: BankFile): string[] {
  const text = bankPayments(CLAIMS, ACCOUNTS, PAY_FROM, bankFile).file!.text;
  expect(text.endsWith("\r\n")).toBe(true);
  return text.slice(0, -2).split("\r\n");
}
