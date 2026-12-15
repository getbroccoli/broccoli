import { expect, it } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import { dateTimeTextOf, hasValue, textValueOf } from "./listField";

type Field = RecordListTypeQuery["recordTypes"][number]["fields"][number];

const today = "2026-12-11";

it("shows a money field with its currency", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "1650", today)).toBe("£1,650");
});

it("shows a money field's pence", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "137.5", today)).toBe("£137.50");
});

it("shows a plain number with grouping and at most two decimals", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER" }), "1650", today)).toBe("1,650");
  expect(textValueOf(fieldOf({ kind: "NUMBER" }), "137.567", today)).toBe("137.57");
});

it("shows a date this year as its weekday, day and month", () => {
  expect(textValueOf(fieldOf({ kind: "DATE" }), "2026-12-11", today)).toBe("Fri 11 Dec");
});

it("shows another year's date with its year", () => {
  expect(textValueOf(fieldOf({ kind: "DATE" }), "2025-12-11", today)).toBe("11 Dec 2025");
});

it("shows stored text that is no day as it is", () => {
  expect(textValueOf(fieldOf({ kind: "DATE" }), "TBD", today)).toBe("TBD");
});

it("shows a date-time's local calendar day this year", () => {
  const instant = new Date(2026, 11, 15, 0, 30).toISOString();

  expect(textValueOf(fieldOf({ kind: "DATETIME" }), instant, today)).toBe("Tue 15 Dec");
});

it("shows another year's date-time with its year", () => {
  const instant = new Date(2025, 11, 11, 12).toISOString();

  expect(textValueOf(fieldOf({ kind: "DATETIME" }), instant, today)).toBe("11 Dec 2025");
});

it("shows a date-time as its exact local instant", () => {
  const instant = new Date(2026, 11, 15, 14, 32).toISOString();

  expect(dateTimeTextOf(instant)).toBe("15 Dec 2026, 14:32");
});

it("shows stored date-time text that is no instant as it is", () => {
  expect(textValueOf(fieldOf({ kind: "DATETIME" }), "TBD", today)).toBe("TBD");
});

it("returns invalid date-time text unchanged", () => {
  expect(dateTimeTextOf("2026-02-30T14:32:00.000Z")).toBe("2026-02-30T14:32:00.000Z");
  expect(dateTimeTextOf("TBD")).toBe("TBD");
});

it.each([undefined, null, "", " ", []])("counts no value: %j", (value) => {
  expect(hasValue(value)).toBe(false);
});

it.each(["done", "0", 0, false, true, ["employee"]])("counts a value: %j", (value) => {
  expect(hasValue(value)).toBe(true);
});

function fieldOf(field: Partial<Field> & Pick<Field, "kind">): Field {
  return {
    name: "value",
    label: "Value",
    filterable: false,
    sortable: false,
    groupable: false,
    to: null,
    required: false,
    default: null,
    options: [],
    currency: null,
    ...field,
  };
}
