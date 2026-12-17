import { expect, it } from "vitest";

import { historyChangeOf, sameFieldValue, storedFieldValue } from "./recordFieldValue";

it("keeps a stored date-time field's ISO instant text", () => {
  expect(storedFieldValue("datetime", "2026-12-15T14:32:00.000Z")).toBe("2026-12-15T14:32:00.000Z");
});

it("stores a date-time field's Date as its UTC instant", () => {
  expect(storedFieldValue("datetime", new Date("2026-12-15T14:32:00.000Z"))).toBe(
    "2026-12-15T14:32:00.000Z",
  );
});

it("stores invalid date-time field text as null", () => {
  expect(storedFieldValue("datetime", "TBD")).toBeNull();
});

it.for([
  { type: "bigint", minor: 18640n },
  { type: "number", minor: 18640 },
  { type: "string", minor: "18640" },
])("reads a money field's stored $type minor as JSON money", ({ minor }) => {
  expect(storedFieldValue("money", { minor, currency: "GBP" })).toEqual({
    minor: "18640",
    currency: "GBP",
  });
});

it("reads an empty money field as null", () => {
  expect(storedFieldValue("money", null)).toBeNull();
});

it.for([
  { name: "the same minor and currency", after: { minor: "18640", currency: "GBP" }, same: true },
  { name: "another minor", after: { minor: "18641", currency: "GBP" }, same: false },
  { name: "another currency", after: { minor: "18640", currency: "EUR" }, same: false },
  { name: "no value", after: null, same: false },
])("compares money with $name", ({ after, same }) => {
  expect(sameFieldValue("money", { minor: "18640", currency: "GBP" }, after)).toBe(same);
});

it("keeps the exact values and currency labels for a money change", () => {
  const change = historyChangeOf(
    cost,
    { minor: "18640", currency: "GBP" },
    { minor: "1250", currency: "EUR" },
    noLabels,
  );

  expect(change).toMatchObject({
    field: "cost",
    oldValue: '{"minor":"18640","currency":"GBP"}',
    oldLabel: "£186.40",
    newValue: '{"minor":"1250","currency":"EUR"}',
    newLabel: "€12.50",
  });
});

it("shows a cleared money value in history as empty", () => {
  const change = historyChangeOf(cost, { minor: "18640", currency: "GBP" }, null, noLabels);

  expect(change).toMatchObject({
    field: "cost",
    oldValue: '{"minor":"18640","currency":"GBP"}',
    oldLabel: "£186.40",
    newValue: null,
    newLabel: null,
  });
});

const cost = { name: "cost", label: "Cost", kind: "money", currency: "company" } as const;
const noLabels = { people: new Map(), links: new Map() };
