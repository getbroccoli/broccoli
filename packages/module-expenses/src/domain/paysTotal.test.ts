import { describe, expect, it } from "vitest";

import { claimCurrency, decidedClaimStatus, linePaysVat, paysTotal } from "./paysTotal";

const FULL = { id: "full", amountMinor: 1000n, paysMinor: null };
const CUT = { id: "cut", amountMinor: 3150n, paysMinor: 2000n };
const CUT_TO_NOTHING = { id: "nothing", amountMinor: 500n, paysMinor: 0n };

describe("paysTotal", () => {
  it.each([
    { of: "no lines", lines: [], total: 0n },
    { of: "a full line", lines: [FULL], total: 1000n },
    { of: "a line its limit cut", lines: [FULL, CUT], total: 3000n },
    { of: "a line cut to nothing", lines: [CUT_TO_NOTHING], total: 0n },
  ])("adds up $of", ({ lines, total }) => {
    expect(paysTotal(lines)).toBe(total);
  });

  it("uses what limits leave of lines not claimed yet, in any order", () => {
    const cuts = new Map([["full", 1n]]);

    expect(paysTotal([FULL, CUT], cuts)).toBe(2001n);
    expect(paysTotal([CUT, FULL], cuts)).toBe(2001n);
  });
});

it.each([
  { line: "a full line", vatMinor: 525n, amountMinor: 3150n, paysMinor: null, vat: 525n },
  { line: "a cut line", vatMinor: 525n, amountMinor: 3150n, paysMinor: 2000n, vat: 333n },
  { line: "a half-penny tie", vatMinor: 1n, amountMinor: 2n, paysMinor: 1n, vat: 1n },
  { line: "a line cut to nothing", vatMinor: 525n, amountMinor: 3150n, paysMinor: 0n, vat: 0n },
])("$line pays $vat VAT", ({ vat, ...line }) => {
  expect(linePaysVat(line)).toBe(vat);
});

it.each([
  [0n, "closed"],
  [1n, "to_pay"],
])("a claim approved for %s is %s", (approvedMinor, status) => {
  expect(decidedClaimStatus(approvedMinor)).toBe(status);
});

describe("claimCurrency", () => {
  const pounds = { totalCurrency: "GBP" };

  it("is the one its expenses share, and none without expenses", () => {
    expect(claimCurrency([pounds, pounds])).toBe("GBP");
    expect(claimCurrency([])).toBeUndefined();
  });

  it("refuses expenses in different currencies", () => {
    expect(() => claimCurrency([pounds, { totalCurrency: "EUR" }])).toThrow(
      "These expenses are in different currencies. Claim each currency on its own.",
    );
  });
});
