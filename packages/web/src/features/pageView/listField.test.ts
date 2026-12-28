import { afterEach, expect, it, vi } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import {
  dateTimeOf,
  dateTimeTextOf,
  dateToneOf,
  hasValue,
  isPicked,
  namedFieldsOf,
  offeredOptions,
  textValueOf,
} from "./listField";

type Field = RecordListTypeQuery["recordTypes"][number]["fields"][number];

const today = "2026-12-11";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("shows a money field with its currency", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "1650")).toBe("£1,650.00");
});

it("shows a money field's pence", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER", currency: "GBP" }), "137.5")).toBe("£137.50");
});

it("shows stored money text as it is", () => {
  expect(textValueOf(moneyField, "£186.40")).toBe("£186.40");
});

it("shows JSON money in its own currency", () => {
  expect(textValueOf(moneyField, '{"minor":"18640","currency":"GBP"}')).toBe("£186.40");
});

it("shows a plain number with grouping and all its decimals", () => {
  expect(textValueOf(fieldOf({ kind: "NUMBER" }), "1650")).toBe("1,650");
  expect(textValueOf(fieldOf({ kind: "NUMBER" }), "1137.0045")).toBe("1,137.0045");
});

it("shows a date as its day, month and year", () => {
  expect(textValueOf(fieldOf({ kind: "DATE" }), "2026-12-11")).toBe("11 Dec 2026");
});

it("shows stored text that is no day as it is", () => {
  expect(textValueOf(fieldOf({ kind: "DATE" }), "TBD")).toBe("TBD");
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

it("shows a date-time's local date and exact time", () => {
  const instant = new Date(2026, 11, 15, 0, 30).toISOString();

  expect(dateTimeOf(instant)).toEqual({
    date: "15 Dec 2026",
    exact: "15 Dec 2026, 00:30",
  });
});

it("returns null for stored date-time text that is no instant", () => {
  expect(dateTimeOf("TBD")).toBeNull();
  expect(dateTimeOf("2026-02-30T14:32:00.000Z")).toBeNull();
});

it("shows a date-time in the viewer's time zone", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.resetModules();
  const listField = await import("./listField");

  expect(listField.dateTimeOf("2026-12-15T00:30:00.000Z")).toEqual({
    date: "14 Dec 2026",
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

it("offers the options in use, and an inactive one only where the record holds it", () => {
  const option = (id: string, active: boolean) => ({
    id,
    label: id,
    tone: null,
    icon: null,
    active,
  });
  const field = fieldOf({ kind: "CHOICE", options: [option("new", true), option("old", false)] });

  expect(offeredOptions(field).map(({ id }) => id)).toEqual(["new"]);
  expect(offeredOptions(field, "old").map(({ id }) => id)).toEqual(["new", "old"]);
});

it.each(["CHOICE", "LINK", "PERSON", "PEOPLE"] as const)("picks a %s value from a list", (kind) => {
  expect(isPicked(fieldOf({ kind }))).toBe(true);
});

it("types a text value", () => {
  expect(isPicked(fieldOf({ kind: "TEXT" }))).toBe(false);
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
    maxLength: null,
    options: [],
    currency: null,
    anyCurrency: false,
    shownWhen: null,
    ...field,
    pastTone: field.pastTone ?? null,
  };
}
