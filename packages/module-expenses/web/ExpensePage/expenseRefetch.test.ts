import { expect, it } from "vitest";

import {
  type ExpenseValues,
  NEW_LINE,
  newValues,
  type TouchedField,
  touchedFields,
  valuesAfterSettledSave,
  valuesOnServer,
} from "./expenseValues";

it("keeps a category chosen while reading a receipt and fills the itemised amounts", () => {
  const baseline = newValues("2026-12-10");
  const local = { ...baseline, lines: [{ ...NEW_LINE, categoryId: "equipment" }] };
  const server = {
    ...baseline,
    split: true,
    lines: [
      { ...NEW_LINE, categoryId: "other", description: "Mouse", amount: "31.98" },
      { ...NEW_LINE, categoryId: "other", description: "Delivery", amount: "3.99" },
    ],
  };

  const result = valuesOnServer(
    local,
    new Set(touchedFields(baseline, local)),
    baseline,
    server,
    null,
  );

  expect(result.values.split).toBe(true);
  expect(result.values.lines).toEqual([
    { ...NEW_LINE, categoryId: "equipment", description: "Mouse", amount: "31.98" },
    { ...NEW_LINE, categoryId: "equipment", description: "Delivery", amount: "3.99" },
  ]);
  expect(result.dirty).toBe(true);
});

it("keeps a chosen VAT rate when the receipt fills a single total and category", () => {
  const baseline = newValues("2026-12-10");
  const local = { ...baseline, lines: [{ ...NEW_LINE, vatRate: "ZERO_RATED" as const }] };
  const server = { ...baseline, lines: [{ ...NEW_LINE, categoryId: "travel", amount: "12.00" }] };

  const result = valuesOnServer(
    local,
    new Set(touchedFields(baseline, local)),
    baseline,
    server,
    null,
  );

  expect(result.values.lines).toEqual([
    { ...NEW_LINE, categoryId: "travel", amount: "12.00", vatRate: "ZERO_RATED" },
  ]);
});

it("keeps the category but drops scanned amounts when the receipt is removed before saving", () => {
  const empty = newValues("2026-12-10");
  const local = { ...empty, lines: [{ ...NEW_LINE, categoryId: "equipment" }] };
  const scanned = {
    ...empty,
    split: true,
    lines: [
      { ...NEW_LINE, description: "Mouse", amount: "31.98" },
      { ...NEW_LINE, description: "Delivery", amount: "3.99" },
    ],
  };
  const first = valuesOnServer(local, new Set(touchedFields(empty, local)), empty, scanned, null);

  const removed = valuesOnServer(first.values, first.touched, scanned, empty, null);

  expect(removed.values).toEqual(local);
});

const blank = newValues("2026-12-10");
const typed = { ...blank, lines: [{ ...NEW_LINE, amount: "12.00" }] };

it("fills the total after undoing a typed amount while the receipt is being read", () => {
  const local = { ...blank, lines: [{ ...NEW_LINE, categoryId: "equipment" }] };
  const server = { ...blank, lines: [{ ...NEW_LINE, amount: "12.00" }] };

  const result = valuesOnServer(local, new Set(["lines", "category"]), blank, server, null);

  expect(result.values.lines).toEqual([{ ...NEW_LINE, categoryId: "equipment", amount: "12.00" }]);
});

it("drops a scanned single total when only its category changed before removing the receipt", () => {
  const local = { ...typed, lines: [{ ...NEW_LINE, amount: "12.00", categoryId: "equipment" }] };

  const result = valuesOnServer(local, new Set(touchedFields(typed, local)), typed, blank, null);

  expect(result.values.lines).toEqual([{ ...NEW_LINE, categoryId: "equipment" }]);
});

it.each([
  ["a typed amount", blank, typed],
  ["a cleared amount", typed, blank],
  [
    "a manual split",
    blank,
    { ...blank, split: true, lines: [NEW_LINE, NEW_LINE] } satisfies ExpenseValues,
  ],
] as const)(
  "keeps %s in the original currency when a foreign receipt arrives",
  (_, before, local) => {
    const server = {
      ...blank,
      foreign: { currency: "EUR", rate: "0.85", source: "ECB_DAILY" as const, charged: "" },
      lines: [{ ...NEW_LINE, amount: "14.00" }],
    };

    const result = valuesOnServer(
      local,
      new Set(touchedFields(before, local)),
      before,
      server,
      null,
    );

    expect(result.values).toEqual(local);
  },
);

it("takes the server values once a pending save lands", () => {
  const local = { ...newValues("2026-12-10"), merchant: " Pret " };
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const server = { ...newValues("2026-12-10"), merchant: "Pret" };
  const pendingSave = { ...newValues("2026-12-10"), merchant: " Pret " };

  const result = valuesOnServer(
    local,
    new Set<TouchedField>(["merchant"]),
    baseline,
    server,
    pendingSave,
  );

  expect(result.values).toEqual(server);
  expect(result.values.merchant).toBe("Pret");
  expect(result.touched.size).toBe(0);
  expect(result.dirty).toBe(false);
});

it("takes the server values when local matches the baseline", () => {
  const local = newValues("2026-12-10");
  const baseline = newValues("2026-12-10");
  const server = { ...newValues("2026-12-08"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(), baseline, server, null);

  expect(result.values).toEqual(server);
  expect(result.touched.size).toBe(0);
  expect(result.dirty).toBe(false);
});

it("keeps a touched field and reports a clean merge", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = { ...newValues("2026-12-10"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.values.merchant).toBe("Pret");
  expect(result.dirty).toBe(false);
});

it("takes an untouched field from the server and is clean when the merge matches it", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = { ...newValues("2026-12-08"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.values.spendDate).toBe("2026-12-08");
  expect(result.values.merchant).toBe("Pret");
  expect(result.dirty).toBe(false);
});

it("is clean when a touched merchant equals the server in valuesOf key order", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = {
    merchant: "Pret",
    spendDate: "2026-12-10",
    description: "",
    people: "1",
    split: false,
    foreign: null,
    lines: newValues("2026-12-10").lines,
  };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.dirty).toBe(false);
  expect(JSON.stringify(result.values)).toBe(JSON.stringify(server));
});

it("takes the server values after a settled save even when they match the baseline", () => {
  const server = newValues("2026-12-10");
  const line = server.lines[0];
  if (!line) throw new Error("missing line");
  server.lines = [{ ...line, amount: "11.40" }];

  const result = valuesAfterSettledSave(server);

  expect(result.values).toEqual(server);
  expect(result.dirty).toBe(false);
  expect(result.touched.size).toBe(0);
});
