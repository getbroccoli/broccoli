import { expect, it } from "vitest";

import {
  type FieldFilter,
  type FilterChip,
  type FilterField,
  type FilterKind,
  type FilterOperator,
  fieldFilterOf,
  isAvailable,
  isOffered,
  newChip,
  operatorsOf,
  withOperator,
} from "./filterChips";

/** A linked record's id, which a chip keeps whatever its cached title. */
const LAPTOP = "4b7d2b90-8a2e-4a1e-8a7c-2f6f6c0f2b1d";
const PROJECTOR = "6a1f8e40-3c1b-4c4e-9a4d-9f19b3a3d0a1";

it.each<{ kind: FilterKind; operators: FilterOperator[] }>([
  { kind: "text", operators: ["contains", "isEmpty", "isNotEmpty"] },
  { kind: "number", operators: ["atLeast", "atMost", "between", "is", "isEmpty", "isNotEmpty"] },
  { kind: "date", operators: ["atLeast", "atMost", "between", "is", "isEmpty", "isNotEmpty"] },
  { kind: "boolean", operators: ["is"] },
  { kind: "choice", operators: ["isAnyOf", "isEmpty", "isNotEmpty"] },
  { kind: "person", operators: ["isAnyOf", "isMe", "isEmpty", "isNotEmpty"] },
  { kind: "labels", operators: ["isAnyOf"] },
  { kind: "link", operators: ["isAnyOf", "isEmpty", "isNotEmpty"] },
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
  { operator: "between", value: [null, null] },
])("sends no condition for an incomplete $operator chip", ({ operator, value }) => {
  expect(fieldFilterOf({ field: "field", operator, value })).toBeNull();
});

it("keeps a scalar value when switching to another scalar operator", () => {
  const chip = { field: "quota", operator: "atLeast", value: 2 } satisfies FilterChip;

  expect(withOperator(chip, "atMost")).toEqual({ field: "quota", operator: "atMost", value: 2 });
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

it("filters by a declared choice with an empty string ID", () => {
  const field: FilterField = {
    name: "assignment",
    label: "Assignment",
    kind: "choice",
    options: [{ id: "", label: "Unassigned" }],
  };
  const chip: FilterChip = { field: field.name, operator: "isAnyOf", value: [""] };

  expect(isAvailable(chip, [field])).toBe(true);
  expect(fieldFilterOf(chip)).toEqual({ field: field.name, inJson: [""] });
});

it.each([
  { name: "available when every label exists", value: ["bug"], available: true },
  { name: "unavailable when a label is gone", value: ["bug", "gone"], available: false },
])("marks a labels chip $name", ({ value, available }) => {
  const chip = { field: "labels", operator: "isAnyOf", value } satisfies FilterChip;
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

it.each([
  { name: "available when every choice option exists", value: ["sales"], available: true },
  {
    name: "unavailable when one choice option was removed",
    value: ["sales", "ops"],
    available: false,
  },
])("marks a chip $name", ({ value, available }) => {
  const chip = {
    field: "department",
    operator: "isAnyOf",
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
