import { afterEach, expect, it, vi } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import {
  dateTimeOf,
  dateTimeTextOf,
  dateToneOf,
  hasValue,
  namedFieldsOf,
  textValueOf,
} from "./listField";

type Field = RecordListTypeQuery["recordTypes"][number]["fields"][number];

const today = "2026-12-11";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("shows a money field with its currency", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "1650", today)).toBe("£1,650");
});

it("shows a money field's pence", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "137.5", today)).toBe("£137.50");
});

it("shows stored money text as it is", () => {
  expect(textValueOf(moneyField, "£186.40", today)).toBe("£186.40");
});

it("shows JSON money in its own currency", () => {
  expect(textValueOf(moneyField, '{"minor":"18640","currency":"GBP"}', today)).toBe("£186.40");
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

it("marks a date before today negative when the field says so", () => {
  expect(dateToneOf("NEGATIVE", "2026-12-10", today)).toBe("NEGATIVE");
});

it("leaves today, a future date and a date without a past tone plain", () => {
  expect(dateToneOf("NEGATIVE", today, today)).toBeNull();
  expect(dateToneOf("NEGATIVE", "2026-12-12", today)).toBeNull();
  expect(dateToneOf(null, "2026-12-10", today)).toBeNull();
  expect(dateToneOf("NEGATIVE", "TBD", today)).toBeNull();
});

it("shows a date-time's local date this year and exact time", () => {
  const instant = new Date(2026, 11, 15, 0, 30).toISOString();

  expect(dateTimeOf(instant, "2026-12-15")).toEqual({
    date: "Tue 15 Dec",
    exact: "15 Dec 2026, 00:30",
  });
});

it("shows another year's date-time with its year", () => {
  const instant = new Date(2025, 11, 11, 12).toISOString();

  expect(dateTimeOf(instant, "2026-12-15")).toEqual({
    date: "11 Dec 2025",
    exact: "11 Dec 2025, 12:00",
  });
});

it("returns null for stored date-time text that is no instant", () => {
  expect(dateTimeOf("TBD", "2026-12-15")).toBeNull();
  expect(dateTimeOf("2026-02-30T14:32:00.000Z", "2026-12-15")).toBeNull();
});

it("shows a date-time in the viewer's time zone", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.resetModules();
  const listField = await import("./listField");

  expect(listField.dateTimeOf("2026-12-15T00:30:00.000Z", "2026-12-14")).toEqual({
    date: "Mon 14 Dec",
    exact: "14 Dec 2026, 16:30",
  });
});

it("shows a date-time as its exact local instant", () => {
  const instant = new Date(2026, 11, 15, 14, 32).toISOString();

  expect(dateTimeTextOf(instant)).toBe("15 Dec 2026, 14:32");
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

it("names the fields admins added where the page asks for them, each once", () => {
  const fields = ["custom.insured", "tag", "acme.vin", "custom.costCentre"].map((name) =>
    fieldOf({ kind: "TEXT", name }),
  );

  expect(namedFieldsOf(["tag", "custom.*", "custom.costCentre"], fields)).toEqual([
    "tag",
    "custom.insured",
    "custom.costCentre",
  ]);
});

it("leaves out the fields a record hides from the viewer", () => {
  const fields = [{ name: "tag" }, { name: "purchasePrice" }];

  expect(namedFieldsOf(["tag", "purchasePrice"], fields, ["purchasePrice"])).toEqual(["tag"]);
});

const moneyField = fieldOf({ kind: "MONEY", currency: "EUR", anyCurrency: true });

function fieldOf(field: Partial<Field> & Pick<Field, "kind">): Field {
  return {
    name: "value",
    label: "Value",
    filterable: false,
    sortable: false,
    searchable: false,
    groupable: false,
    formula: null,
    to: null,
    required: false,
    default: null,
    options: [],
    currency: null,
    anyCurrency: false,
    shownWhen: null,
    ...field,
    pastTone: field.pastTone ?? null,
  };
}
