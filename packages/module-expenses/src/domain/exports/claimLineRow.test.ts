import { expect, it } from "vitest";

import { claimLineRow, type ClaimLineRecord } from "./claimLineRow";

it("gives a line its net, VAT, gross and ledger code beside its claim's payment", () => {
  expect(claimLineRow(MEAL)).toEqual({
    "Claim id": "0193e1",
    Claim: "Leeds client visit",
    Employee: "Aisha Begum",
    Submitted: "2026-12-11",
    "Paid date": "2026-12-16",
    "Payment method": "Bank transfer",
    "Payment reference": "DEC-26",
    "Expense status": "Approved",
    "Spend date": "2026-12-10",
    Merchant: "Pret",
    Description: "Lunch",
    Category: "Meals",
    "Ledger code": "6400",
    Net: "10.00",
    VAT: "2.00",
    Gross: "12.00",
    Currency: "GBP",
    "VAT rate": "20",
    "Original amount": "",
    "Original currency": "",
    Rate: "",
    "Rate source": "",
    Miles: "",
    "Mileage rate": "",
    "Taxable excess": "0.00",
    "Receipt amount": "12.00",
  });
});

it("gives a mileage line its miles and rate, and no merchant, ledger code or VAT rate", () => {
  expect(claimLineRow(MILEAGE)).toMatchObject({
    Merchant: "",
    Category: "Mileage",
    "Ledger code": "",
    Net: "66.00",
    VAT: "0.00",
    Gross: "66.00",
    "VAT rate": "",
    Miles: "120.0",
    "Mileage rate": "55",
  });
});

it("gives a foreign dinner its original amount, currency, rate and source", () => {
  const dinner: ClaimLineRecord = {
    ...MEAL,
    amountMinor: 4_312n,
    vatMinor: 719n,
    originalCurrency: "EUR",
    originalMinor: 5_000n,
    rate: "0.8624000000",
    source: "ecb_daily",
  };

  expect(claimLineRow(dinner)).toMatchObject({
    Net: "35.93",
    VAT: "7.19",
    Gross: "43.12",
    Currency: "GBP",
    "Original amount": "50.00",
    "Original currency": "EUR",
    Rate: "0.8624000000",
    "Rate source": "ECB daily",
  });
});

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
};
