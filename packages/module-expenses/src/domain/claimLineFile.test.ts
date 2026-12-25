import { describe, expect, it } from "vitest";

import { claimDisplayTitle, claimLinesFile, type ClaimLineRecord } from "./claimLineFile";

const MEAL: ClaimLineRecord = {
  claimId: "0193e1",
  claimTitle: "Leeds client visit",
  employeeName: "Aisha Begum",
  submittedOn: "2026-12-11",
  paidOn: "2026-12-16",
  paymentMethod: "bank_transfer",
  paymentReference: "DEC-26",
  expenseStatus: "approved",
  spendDate: "2026-12-10",
  merchant: "Pret",
  description: "Lunch",
  categoryName: "Meals",
  ledgerCode: "6400",
  amountMinor: 1_200n,
  vatMinor: 200n,
  receiptAmountMinor: 1_200n,
  vatRate: "standard_20",
  currency: "GBP",
  miles: null,
  ratePence: null,
  taxableMinor: 0n,
  originalCurrency: null,
  originalMinor: null,
  rate: null,
  source: null,
  claimFields: { centre: "North" },
  expenseFields: { project: "Atlas" },
};

const MILEAGE: ClaimLineRecord = {
  ...MEAL,
  merchant: null,
  description: "Client visit",
  categoryName: "Mileage",
  ledgerCode: null,
  amountMinor: 6_600n,
  vatMinor: 0n,
  receiptAmountMinor: 6_600n,
  vatRate: "no_vat",
  miles: "120.0",
  ratePence: 55,
  taxableMinor: 0n,
  claimFields: { centre: "North" },
  expenseFields: { project: "Atlas" },
};

const FIELDS = {
  claim: [{ id: "centre", label: "Cost centre" }],
  expense: [{ id: "project", label: "Project" }],
};

describe("claimLinesFile", () => {
  it("prints every line with net, VAT, gross, the ledger code and custom fields repeated", () => {
    const file = claimLinesFile([MEAL, MILEAGE], FIELDS);

    expect(file.name).toBe("claim-lines.csv");
    expect(file.rowCount).toBe(2);
    expect(rows(file.text)[0]).toEqual([
      "Claim id",
      "Claim",
      "Employee",
      "Submitted",
      "Paid date",
      "Payment method",
      "Payment reference",
      "Expense status",
      "Spend date",
      "Merchant",
      "Description",
      "Category",
      "Ledger code",
      "Net",
      "VAT",
      "Gross",
      "Currency",
      "VAT rate",
      "Original amount",
      "Original currency",
      "Rate",
      "Rate source",
      "Miles",
      "Mileage rate",
      "Taxable excess",
      "Receipt amount",
      "Cost centre",
      "Project",
    ]);
    expect(rows(file.text)[1]).toEqual([
      "0193e1",
      "Leeds client visit",
      "Aisha Begum",
      "2026-12-11",
      "2026-12-16",
      "Bank transfer",
      "DEC-26",
      "Approved",
      "2026-12-10",
      "Pret",
      "Lunch",
      "Meals",
      "6400",
      "10.00",
      "2.00",
      "12.00",
      "GBP",
      "20",
      "",
      "",
      "",
      "",
      "",
      "",
      "0.00",
      "12.00",
      "North",
      "Atlas",
    ]);
    expect(rows(file.text)[2]).toEqual([
      "0193e1",
      "Leeds client visit",
      "Aisha Begum",
      "2026-12-11",
      "2026-12-16",
      "Bank transfer",
      "DEC-26",
      "Approved",
      "2026-12-10",
      "",
      "Client visit",
      "Mileage",
      "",
      "66.00",
      "0.00",
      "66.00",
      "GBP",
      "",
      "",
      "",
      "",
      "",
      "120.0",
      "55",
      "0.00",
      "66.00",
      "North",
      "Atlas",
    ]);
  });

  it("prints a foreign dinner's original amount, currency, rate and source", () => {
    const file = claimLinesFile(
      [
        {
          ...MEAL,
          amountMinor: 4_312n,
          vatMinor: 719n,
          originalCurrency: "EUR",
          originalMinor: 5_000n,
          rate: "0.8624000000",
          source: "ecb_daily",
        },
      ],
      { claim: [], expense: [] },
    );
    const line = rows(file.text)[1]!;
    const header = rows(file.text)[0]!;

    expect(line[header.indexOf("Net")]).toBe("35.93");
    expect(line[header.indexOf("VAT")]).toBe("7.19");
    expect(line[header.indexOf("Gross")]).toBe("43.12");
    expect(line[header.indexOf("Currency")]).toBe("GBP");
    expect(line[header.indexOf("Original amount")]).toBe("50.00");
    expect(line[header.indexOf("Original currency")]).toBe("EUR");
    expect(line[header.indexOf("Rate")]).toBe("0.8624000000");
    expect(line[header.indexOf("Rate source")]).toBe("ECB daily");
  });

  it("quotes a cell that holds a comma, a quote or a line break", () => {
    const file = claimLinesFile(
      [{ ...MEAL, merchant: 'Say "hi", then', description: "Line one\nLine two" }],
      { claim: [], expense: [] },
    );

    expect(file.text).toContain('"Say ""hi"", then"');
    expect(file.text).toContain('"Line one\nLine two"');
    expect(file.text.startsWith("\uFEFF")).toBe(true);
    expect(file.text.endsWith("\r\n")).toBe(true);
  });

  it("keeps a spreadsheet from running an employee's text, and leaves a number alone", () => {
    const file = claimLinesFile(
      [
        {
          ...MEAL,
          merchant: "=1+1",
          description: "＠SUM(A1)",
          claimFields: { centre: "+44 20 7946 0958" },
          expenseFields: { project: "-5" },
        },
      ],
      FIELDS,
    );

    const cells = rows(file.text)[1]!;
    expect(cells).toEqual(
      expect.arrayContaining(["'=1+1", "'＠SUM(A1)", "+44 20 7946 0958", "-5"]),
    );
  });

  it("guards text that already starts with an apostrophe, so an import reads it back unchanged", () => {
    const file = claimLinesFile([{ ...MEAL, merchant: "'=1+1" }], FIELDS);

    expect(rows(file.text)[1]).toContain("''=1+1");
  });

  it("is a header only when no line matches", () => {
    const file = claimLinesFile([], { claim: [], expense: [] });

    expect(file.rowCount).toBe(0);
    expect(file.text).toBe(
      "\uFEFFClaim id,Claim,Employee,Submitted,Paid date,Payment method,Payment reference,Expense status,Spend date,Merchant,Description,Category,Ledger code,Net,VAT,Gross,Currency,VAT rate,Original amount,Original currency,Rate,Rate source,Miles,Mileage rate,Taxable excess,Receipt amount\r\n",
    );
  });
});

describe("claimDisplayTitle", () => {
  it("names an untitled claim the way the screen does, in London", () => {
    expect(claimDisplayTitle(null, new Date("2026-06-01T23:30:00Z"))).toBe("Claim of 2 Jun 2026");
    expect(claimDisplayTitle("  ", new Date("2026-06-01T23:30:00Z"))).toBe("Claim of 2 Jun 2026");
    expect(claimDisplayTitle("Leeds", new Date("2026-06-01T23:30:00Z"))).toBe("Leeds");
  });
});

/** The file's rows. Enough for cells that hold no comma, quote or line break. */
function rows(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n$/, "")
    .split("\r\n")
    .map((line) => line.split(","));
}
