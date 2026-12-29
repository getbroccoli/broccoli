import { expect, test } from "vitest";

import { OLIVER, PRIYA, sampleClaim, sampleLine } from "./exportSamples";
import { quickBooksBills } from "./quickBooksBills";
import { sage50Bills } from "./sage50Bills";
import { sageAccountingBills } from "./sageAccountingBills";

const MILEAGE = sampleLine({
  description: null,
  merchant: null,
  kind: "mileage",
  categoryName: "Mileage",
  ledgerCode: "7400",
  amountMinor: 900n,
  vatMinor: 0n,
  vatRate: "no_vat",
});
const CLAIM = sampleClaim({ lines: [sampleLine(), MILEAGE] });
const SUPPLIER_CODES = new Map([[OLIVER.id, "BENNO"]]);
const TAX_CODES = { standard_20: "T1", reduced_5: "T5", zero_rated: "T0", no_vat: "T9" };

test("writes purchase invoices for Sage 50, one row per line", () => {
  expect(sage50Bills({ claims: [CLAIM], supplierCodes: SUPPLIER_CODES }, TAX_CODES)).toEqual({
    rows: [
      {
        "Transaction Type": "PI",
        Account: "BENNO",
        "Nominal Code": "7406",
        Department: "",
        Date: "18/12/2026",
        Reference: "7F3A21C9",
        Details: "Team lunch",
        Net: "38.50",
        "T/C": "T1",
        Tax: "7.70",
        "Exchange Rate": "1",
      },
      {
        "Transaction Type": "PI",
        Account: "BENNO",
        "Nominal Code": "7400",
        Department: "",
        Date: "18/12/2026",
        Reference: "7F3A21C9",
        Details: "Mileage",
        Net: "9.00",
        "T/C": "T9",
        Tax: "0.00",
        "Exchange Rate": "1",
      },
    ],
    problems: [],
  });
});

test("names every code Sage 50 would miss, and downloads anyway", () => {
  const claims = [
    sampleClaim({ lines: [sampleLine({ ledgerCode: null })] }),
    sampleClaim({ person: PRIYA, lines: [sampleLine({ ledgerCode: null })] }),
  ];

  const { rows, problems } = sage50Bills(
    { claims, supplierCodes: new Map() },
    { ...TAX_CODES, standard_20: null },
  );

  expect(rows[0]).toMatchObject({ Account: null, "Nominal Code": null, "T/C": null });
  expect(problems).toEqual([
    {
      message:
        "Oliver Bennett and Priya Shah have no supplier code. Add them on their People pages, or download anyway.",
      blocks: false,
    },
    {
      message:
        "Meals has no ledger code. Add it in Settings › Expenses › Categories, or download anyway.",
      blocks: false,
    },
    {
      message:
        "20% has no Sage 50 tax code. Add it in Settings › Expenses › Exports, or download anyway.",
      blocks: false,
    },
  ]);
});

test("sends a missing mileage code to the page that holds it", () => {
  const claims = [sampleClaim({ lines: [{ ...MILEAGE, ledgerCode: null }] })];

  expect(sage50Bills({ claims, supplierCodes: SUPPLIER_CODES }, TAX_CODES).problems).toEqual([
    {
      message:
        "Mileage has no ledger code. Add it in Settings › Expenses › Exports, or download anyway.",
      blocks: false,
    },
  ]);
});

test("warns about a code longer than Sage 50 keeps", () => {
  const claims = [sampleClaim({ lines: [sampleLine({ ledgerCode: "7406-TRAVEL" })] })];

  expect(sage50Bills({ claims, supplierCodes: SUPPLIER_CODES }, TAX_CODES).problems).toEqual([
    {
      message:
        "Sage 50 takes codes of up to 8 characters, and “7406-TRAVEL” is longer. Shorten it, or download anyway.",
      blocks: false,
    },
  ]);
});

test("writes a Sage Accounting file with VAT for a registered company", () => {
  const { file } = sageAccountingBills(
    { claims: [CLAIM], supplierCodes: SUPPLIER_CODES },
    { vatRegistered: true },
  );

  expect(file).toEqual({
    name: "sage-accounting.csv",
    text: [
      "Type,Supplier Reference,Date,Supplier Name,Reference,Ledger Account,Details,Net,VAT Rate,VAT,Total,Analysis Type 1,Analysis Type 2,Analysis Type 3",
      "Invoice,BENNO,18-12-2026,Oliver Bennett,7F3A21C9,7406,Team lunch,38.50,Standard,7.70,46.20,,,",
      "Invoice,BENNO,18-12-2026,Oliver Bennett,7F3A21C9,7400,Mileage,9.00,No VAT,0.00,9.00,,,",
      "",
    ].join("\r\n"),
  });
});

test("writes a Sage Accounting file without the VAT columns for other companies", () => {
  const { file } = sageAccountingBills(
    { claims: [sampleClaim()], supplierCodes: SUPPLIER_CODES },
    { vatRegistered: false },
  );

  expect(file?.text).toBe(
    [
      "Type,Supplier Reference,Date,Supplier Name,Reference,Ledger Account,Details,Total,Analysis Type 1,Analysis Type 2,Analysis Type 3",
      "Invoice,BENNO,18-12-2026,Oliver Bennett,7F3A21C9,7406,Team lunch,46.20,,,",
      "",
    ].join("\r\n"),
  );
});

test("stops a file bigger than Sage Accounting takes", () => {
  const long = sampleLine({ description: "Team lunch ".repeat(1_000) });
  const claims = [sampleClaim({ lines: Array.from({ length: 50 }, () => long) })];

  const { problems } = sageAccountingBills(
    { claims, supplierCodes: SUPPLIER_CODES },
    { vatRegistered: true },
  );

  expect(problems).toEqual([
    {
      message:
        "Sage Accounting takes files of up to 0.5 MB, and this one is bigger. Choose fewer claims.",
      blocks: true,
    },
  ]);
});

test("writes bills for QuickBooks Online with the person as the supplier", () => {
  expect(quickBooksBills({ claims: [sampleClaim()] })).toEqual({
    rows: [
      {
        "Bill no.": "7F3A21C9",
        Supplier: "Oliver Bennett",
        "Bill Date": "18/12/2026",
        "Due Date": "18/12/2026",
        Account: "7406",
        "Line Description": "Team lunch",
        "Line Amount": "38.50",
        "Line Tax Code": "20%",
        "Line Tax Amount": "7.70",
      },
    ],
    problems: [],
  });
});
