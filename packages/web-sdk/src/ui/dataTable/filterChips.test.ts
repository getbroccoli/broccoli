/* eslint-disable max-lines -- Keep the filter chip and value cases on the shared field fixtures. */
import { expect, it } from "vitest";

import { formatCalendarDate } from "../../format";
import {
  type FieldFilter,
  type FilterChip,
  type FilterField,
  type FilterKind,
  type FilterOperator,
  fieldFilterOf,
  filterChipSchema,
  filterChipValueText,
  filterOptionLabelOf,
  isAvailable,
  isOffered,
  newChip,
  operatorsOf,
  withOperator,
} from "./filterChips";

/** A linked record's id, which a chip keeps whatever its cached title. */
const LAPTOP = "4b7d2b90-8a2e-4a1e-8a7c-2f6f6c0f2b1d";
const PROJECTOR = "6a1f8e40-3c1b-4c4e-9a4d-9f19b3a3d0a1";
const valueText = {
  yes: "Yes",
  no: "No",
  select: "Select an option",
  unavailable: "Unavailable",
};

it.each<{ kind: FilterKind; operators: FilterOperator[] }>([
  { kind: "text", operators: ["contains", "isEmpty", "isNotEmpty"] },
  { kind: "number", operators: ["atLeast", "atMost", "between", "is", "isEmpty", "isNotEmpty"] },
  { kind: "date", operators: ["atLeast", "atMost", "between", "is", "isEmpty", "isNotEmpty"] },
  { kind: "boolean", operators: ["is"] },
  { kind: "choice", operators: ["isAnyOf", "notAnyOf", "isEmpty", "isNotEmpty"] },
  { kind: "person", operators: ["isAnyOf", "notAnyOf", "isMe", "isEmpty", "isNotEmpty"] },
  { kind: "labels", operators: ["isAnyOf", "notAnyOf"] },
  { kind: "link", operators: ["isAnyOf", "notAnyOf", "isEmpty", "isNotEmpty"] },
])("offers the operators for $kind in order", ({ kind, operators }) => {
  expect(operatorsOf(kind)).toEqual(operators);
});

it.each<{ kind: FilterKind; operator: FilterOperator; value: unknown }>([
  { kind: "text", operator: "contains", value: "" },
  { kind: "number", operator: "atLeast", value: null },
  { kind: "date", operator: "atLeast", value: null },
  { kind: "boolean", operator: "is", value: null },
  { kind: "choice", operator: "isAnyOf", value: [] },
  { kind: "person", operator: "isAnyOf", value: [] },
  { kind: "labels", operator: "isAnyOf", value: [] },
  { kind: "link", operator: "isAnyOf", value: [] },
])("starts a $kind chip with $operator and an empty value", ({ kind, operator, value }) => {
  const field = { name: "field", label: "Field", kind };

  expect(newChip(field)).toEqual({ field: field.name, operator, value });
});

it.each<{ operator: FilterOperator; value: unknown; condition: Omit<FieldFilter, "field"> }>([
  { operator: "contains", value: "lead", condition: { contains: "lead" } },
  { operator: "is", value: false, condition: { equalsJson: false } },
  { operator: "isAnyOf", value: ["sales", "ops"], condition: { inJson: ["sales", "ops"] } },
  { operator: "notAnyOf", value: ["sales", "ops"], condition: { notInJson: ["sales", "ops"] } },
  { operator: "isMe", value: null, condition: { isMe: true } },
  { operator: "atLeast", value: 0, condition: { fromJson: 0 } },
  { operator: "atMost", value: "2026-03-01", condition: { toJson: "2026-03-01" } },
  { operator: "between", value: [2, 7], condition: { fromJson: 2, toJson: 7 } },
  { operator: "isEmpty", value: null, condition: { isEmpty: true } },
  { operator: "isNotEmpty", value: null, condition: { isEmpty: false } },
])("maps $operator to its field condition", ({ operator, value, condition }) => {
  const chip = { field: "field", operator, value };

  expect(fieldFilterOf(chip)).toEqual({ field: chip.field, ...condition });
});

it.each([
  { bound: "upper", value: [2, null], condition: { fromJson: 2 } },
  { bound: "lower", value: [null, 7], condition: { toJson: 7 } },
])("omits a missing $bound bound from a range condition", ({ value, condition }) => {
  const chip = { field: "quota", operator: "between", value } satisfies FilterChip;

  expect(fieldFilterOf(chip)).toStrictEqual({ field: "quota", ...condition });
});

it.each<{ offered: boolean; chip: FilterChip }>([
  { offered: true, chip: { field: "status", operator: "isAnyOf", value: ["planned"] } },
  { offered: false, chip: { field: "status", operator: "is", value: "planned" } },
  { offered: false, chip: { field: "missing", operator: "contains", value: "x" } },
])("says whether the bar offers a $chip.operator chip on $chip.field", ({ offered, chip }) => {
  const fields: FilterField[] = [
    { name: "status", label: "Status", kind: "choice", options: [{ id: "planned", label: "P" }] },
  ];

  expect(isOffered(chip, fields)).toBe(offered);
});

it.each<{ operator: FilterOperator; value: unknown }>([
  { operator: "contains", value: "" },
  { operator: "is", value: null },
  { operator: "atLeast", value: null },
  { operator: "atMost", value: null },
  { operator: "isAnyOf", value: [] },
  { operator: "notAnyOf", value: [] },
  { operator: "between", value: [null, null] },
])("sends no condition for an incomplete $operator chip", ({ operator, value }) => {
  expect(fieldFilterOf({ field: "field", operator, value })).toBeNull();
});

it("keeps a scalar value when switching to another scalar operator", () => {
  const chip = { field: "quota", operator: "atLeast", value: 2 } satisfies FilterChip;

  expect(withOperator(chip, "atMost")).toEqual({ field: "quota", operator: "atMost", value: 2 });
});

it.each<{ from: FilterOperator; to: FilterOperator }>([
  { from: "isAnyOf", to: "notAnyOf" },
  { from: "notAnyOf", to: "isAnyOf" },
])("keeps a list value when switching from $from to $to", ({ from, to }) => {
  const chip = { field: "status", operator: from, value: ["planned"] } satisfies FilterChip;

  expect(withOperator(chip, to)).toEqual({
    field: "status",
    operator: to,
    value: ["planned"],
  });
});

it.each<{ from: FilterOperator; value: unknown; to: FilterOperator; empty: unknown }>([
  { from: "isEmpty", value: null, to: "contains", empty: "" },
  { from: "between", value: [2, 7], to: "is", empty: null },
  { from: "isMe", value: null, to: "isAnyOf", empty: [] },
  { from: "atLeast", value: 2, to: "between", empty: [null, null] },
  { from: "contains", value: "lead", to: "isEmpty", empty: null },
])("clears the value when switching from $from to $to", ({ from, value, to, empty }) => {
  const chip = { field: "field", operator: from, value };

  expect(withOperator(chip, to)).toEqual({ field: chip.field, operator: to, value: empty });
});

it("marks a chip unavailable when its field is unknown", () => {
  const chip = { field: "jobTitle", operator: "contains", value: "lead" } satisfies FilterChip;
  const fields: FilterField[] = [{ name: "startDate", label: "Start date", kind: "date" }];

  expect(isAvailable(chip, fields)).toBe(false);
});

it("sends a labels chip as one condition on the labels field, which the port filters as its labels argument", () => {
  const chip: FilterChip = { field: "labels", operator: "isAnyOf", value: ["bug", "urgent"] };

  expect(fieldFilterOf(chip)).toEqual({ field: "labels", inJson: ["bug", "urgent"] });
});

it("sends a notAnyOf labels chip as one notInJson condition on the labels field", () => {
  const chip: FilterChip = { field: "labels", operator: "notAnyOf", value: ["bug", "urgent"] };

  expect(fieldFilterOf(chip)).toEqual({ field: "labels", notInJson: ["bug", "urgent"] });
});

it.each<{ operator: FilterOperator; condition: Omit<FieldFilter, "field"> }>([
  { operator: "isAnyOf", condition: { inJson: [""] } },
  { operator: "notAnyOf", condition: { notInJson: [""] } },
])(
  "filters by a declared choice with an empty string ID using $operator",
  ({ operator, condition }) => {
    const field: FilterField = {
      name: "assignment",
      label: "Assignment",
      kind: "choice",
      options: [{ id: "", label: "Unassigned" }],
    };
    const chip: FilterChip = { field: field.name, operator, value: [""] };

    expect(isAvailable(chip, [field])).toBe(true);
    expect(fieldFilterOf(chip)).toEqual({ field: field.name, ...condition });
  },
);

it.each<{ name: string; operator?: FilterOperator; value: string[]; available: boolean }>([
  { name: "available when every label exists", value: ["bug"], available: true },
  { name: "unavailable when a label is gone", value: ["bug", "gone"], available: false },
  {
    name: "available when every label exists for notAnyOf",
    operator: "notAnyOf",
    value: ["bug"],
    available: true,
  },
  {
    name: "unavailable when a label is gone for notAnyOf",
    operator: "notAnyOf",
    value: ["bug", "gone"],
    available: false,
  },
])("marks a labels chip $name", ({ operator = "isAnyOf", value, available }) => {
  const chip = { field: "labels", operator, value } satisfies FilterChip;
  const fields: FilterField[] = [
    {
      name: "labels",
      label: "Labels",
      kind: "labels",
      options: [{ id: "bug", label: "Bug" }],
    },
  ];

  expect(isAvailable(chip, fields)).toBe(available);
});

it.each<{
  name: string;
  kind: "link" | "person";
  options: FilterField["options"];
}>([
  { name: "no options are cached", kind: "link", options: [] },
  {
    name: "only some titles are cached",
    kind: "link",
    options: [{ id: LAPTOP, label: "A laptop" }],
  },
  { name: "no options are cached", kind: "person", options: [] },
  {
    name: "only some titles are cached",
    kind: "person",
    options: [{ id: LAPTOP, label: "A laptop" }],
  },
])("keeps a $kind notAnyOf chip's ids while $name", ({ kind, options }) => {
  const value = [LAPTOP, PROJECTOR];
  const chip = { field: "asset", operator: "notAnyOf", value } satisfies FilterChip;
  const fields: FilterField[] = [
    {
      name: "asset",
      label: "Asset",
      kind,
      ...(kind === "link" && { to: "acme.example.Asset" }),
      options,
    },
  ];

  expect(isAvailable(chip, fields)).toBe(true);
  expect(fieldFilterOf(chip)).toEqual({ field: "asset", notInJson: value });
});

it.each([
  { name: "keeps a link chip's ids while their titles refresh", options: [] },
  {
    name: "keeps a link chip's ids while only some of their titles are cached",
    options: [{ id: LAPTOP, label: "A laptop" }],
  },
])("$name", ({ options }) => {
  const value = [LAPTOP, PROJECTOR];
  const chip = { field: "asset", operator: "isAnyOf", value } satisfies FilterChip;
  const fields: FilterField[] = [
    {
      name: "asset",
      label: "Asset",
      kind: "link",
      to: "acme.example.Asset",
      options,
    },
  ];

  expect(isAvailable(chip, fields)).toBe(true);
  expect(fieldFilterOf(chip)).toEqual({ field: "asset", inJson: value });
});

it.each<{ name: string; operator?: FilterOperator; value: string[]; available: boolean }>([
  { name: "available when every choice option exists", value: ["sales"], available: true },
  {
    name: "unavailable when one choice option was removed",
    value: ["sales", "ops"],
    available: false,
  },
  {
    name: "available when every choice option exists for notAnyOf",
    operator: "notAnyOf",
    value: ["sales"],
    available: true,
  },
  {
    name: "unavailable when one choice option was removed for notAnyOf",
    operator: "notAnyOf",
    value: ["sales", "ops"],
    available: false,
  },
])("marks a chip $name", ({ operator = "isAnyOf", value, available }) => {
  const chip = {
    field: "department",
    operator,
    value,
  } satisfies FilterChip;
  const fields: FilterField[] = [
    {
      name: "department",
      label: "Department",
      kind: "choice",
      options: [{ id: "sales", label: "Sales" }],
    },
  ];

  expect(isAvailable(chip, fields)).toBe(available);
});

it("accepts a notAnyOf chip with a string list", () => {
  expect(
    filterChipSchema.safeParse({ field: "status", operator: "notAnyOf", value: ["a"] }).success,
  ).toBe(true);
});

it("rejects a notAnyOf chip with a non-array value", () => {
  expect(
    filterChipSchema.safeParse({ field: "status", operator: "notAnyOf", value: "a" }).success,
  ).toBe(false);
});

it.each<{ name: string; chip: FilterChip }>([
  { name: "NUL in a range", chip: { field: "date", operator: "between", value: ["\u0000", "b"] } },
  {
    name: "surrogate in a range",
    chip: { field: "date", operator: "between", value: ["\uD800", "b"] },
  },
  { name: "NUL in a scalar", chip: { field: "f", operator: "is", value: "a\u0000b" } },
  { name: "surrogate in a list", chip: { field: "f", operator: "notAnyOf", value: ["a\uD800b"] } },
])("rejects a chip with $name", ({ chip }) => {
  expect(filterChipSchema.safeParse(chip).success).toBe(false);
});

it.each<{ operator: FilterOperator; condition: Omit<FieldFilter, "field"> }>([
  { operator: "isAnyOf", condition: { inJson: ["truck-1"] } },
  { operator: "notAnyOf", condition: { notInJson: ["truck-1"] } },
])("keeps a link chip with a non-UUID record id for $operator", ({ operator, condition }) => {
  const chip = { field: "truck", operator, value: ["truck-1"] } satisfies FilterChip;
  const fields: FilterField[] = [
    { name: "truck", label: "Truck", kind: "link", to: "acme.example.Truck" },
  ];

  expect(isAvailable(chip, fields)).toBe(true);
  expect(fieldFilterOf(chip)).toEqual({ field: "truck", ...condition });
});

it.each<FilterOperator>(["isAnyOf", "notAnyOf"])(
  "rejects a non-UUID person chip for %s",
  (operator) => {
    const chip = { field: "owner", operator, value: ["truck-1"] } satisfies FilterChip;
    const fields: FilterField[] = [{ name: "owner", label: "Owner", kind: "person" }];

    expect(isAvailable(chip, fields)).toBe(false);
  },
);

it("uses a matching option label over a person label", () => {
  const field = { options: [{ id: "ada", label: "Ada" }] };

  expect(filterOptionLabelOf(field, "ada", "Unavailable", () => "Wrong")).toBe("Ada");
});

it("uses the person label when no option matches", () => {
  const personLabel = (id: string) => (id === "ada" ? "Ada Lovelace" : undefined);

  expect(filterOptionLabelOf({ options: [] }, "ada", "Unavailable", personLabel)).toBe(
    "Ada Lovelace",
  );
});

it("uses the unavailable label when no option or person label matches", () => {
  const personLabel = () => undefined;

  expect(filterOptionLabelOf({ options: [] }, "gone", "Unavailable", personLabel)).toBe(
    "Unavailable",
  );
});

it("joins a choice chip's option labels", () => {
  const field: FilterField = {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "done", label: "Done" },
    ],
  };

  expect(filterChipValueText(field, "isAnyOf", ["planned", "done"], valueText)).toBe(
    "Planned, Done",
  );
});

it("joins a labels chip's option labels", () => {
  const field: FilterField = {
    name: "labels",
    label: "Labels",
    kind: "labels",
    options: [
      { id: "bug", label: "Bug" },
      { id: "urgent", label: "Urgent" },
    ],
  };

  expect(filterChipValueText(field, "notAnyOf", ["bug", "urgent"], valueText)).toBe("Bug, Urgent");
});

it("uses person labels with an unavailable fallback in a person chip", () => {
  const field: FilterField = { name: "owner", label: "Owner", kind: "person" };
  const personLabel = (id: string) => (id === "ada" ? "Ada Lovelace" : undefined);

  expect(filterChipValueText(field, "isAnyOf", ["ada", "gone"], valueText, personLabel)).toBe(
    "Ada Lovelace, Unavailable",
  );
});

it.each([
  { value: true, shown: "Yes" },
  { value: false, shown: "No" },
])("shows a boolean chip with $value as $shown", ({ value, shown }) => {
  const field: FilterField = { name: "done", label: "Done", kind: "boolean" };

  expect(filterChipValueText(field, "is", value, valueText)).toBe(shown);
});

it("formats a date chip's value with formatCalendarDate", () => {
  const field: FilterField = { name: "date", label: "Date", kind: "date" };
  const formatted = formatCalendarDate("2026-03-04");

  expect(formatted).not.toBeNull();
  expect(filterChipValueText(field, "atLeast", "2026-03-04", valueText)).toBe(formatted);
});

it.each([
  {
    name: "number",
    field: { name: "points", label: "Points", kind: "number" } satisfies FilterField,
    operator: "atLeast" as const,
    value: 0,
    shown: "0",
  },
  {
    name: "text",
    field: { name: "reference", label: "Reference", kind: "text" } satisfies FilterField,
    operator: "contains" as const,
    value: "urgent",
    shown: "urgent",
  },
])("shows a $name chip's value as text", ({ field, operator, value, shown }) => {
  expect(filterChipValueText(field, operator, value, valueText)).toBe(shown);
});

it.each([
  { name: "two bounds", value: [2, 7], shown: "2 – 7" },
  { name: "a missing upper bound", value: [2, null], shown: "2 – Select an option" },
  { name: "a missing lower bound", value: [null, 7], shown: "Select an option – 7" },
  { name: "both bounds null", value: [null, null], shown: "Select an option" },
])("shows a between number chip with $name", ({ value, shown }) => {
  const field: FilterField = { name: "points", label: "Points", kind: "number" };

  expect(filterChipValueText(field, "between", value, valueText)).toBe(shown);
});

it("formats both date bounds of a between chip", () => {
  const field: FilterField = { name: "date", label: "Date", kind: "date" };
  const from = formatCalendarDate("2026-01-01");
  const to = formatCalendarDate("2026-03-04");

  expect(filterChipValueText(field, "between", ["2026-01-01", "2026-03-04"], valueText)).toBe(
    `${from} – ${to}`,
  );
});

it.each<{ operator: FilterOperator; field: FilterField }>([
  {
    operator: "isMe",
    field: { name: "owner", label: "Owner", kind: "person" },
  },
  {
    operator: "isEmpty",
    field: { name: "status", label: "Status", kind: "choice" },
  },
  {
    operator: "isNotEmpty",
    field: { name: "notes", label: "Notes", kind: "text" },
  },
])("shows an empty value for $operator", ({ operator, field }) => {
  expect(filterChipValueText(field, operator, null, valueText)).toBe("");
});
