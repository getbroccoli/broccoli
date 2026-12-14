import { expect, it } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import { textValueOf, hasValue } from "./listField";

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
