import { expect, it } from "vitest";

import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";

import { fieldsLeftOpen, viewChipsOf } from "./viewChipsOf";

const OWNER_ID = "4b7d2b90-8a2e-4a1e-8a7c-2f6f6c0f2b1d";
const LABEL_ID = "6a1f8e40-3c1b-4c4e-9a4d-9f19b3a3d0a1";

const status = { name: "status", kind: "CHOICE" };
const owner = { name: "owner", kind: "PERSON" };

it.each([{ equals: "planned" }, { isMe: true as const }, { isEmpty: true }])(
  "leaves out a field the list holds to one value with %j",
  (condition) => {
    const open = fieldsLeftOpen([status, owner], [{ field: "status", ...condition }]);

    expect(open).toEqual([owner]);
  },
);

it.each([{ in: ["planned", "done"] }, { isEmpty: false }, { equals: undefined }])(
  "keeps a field the list only narrows with %j",
  (condition) => {
    expect(fieldsLeftOpen([status], [{ field: "status", ...condition }])).toEqual([status]);
  },
);

it("keeps labels beside one required label, as a record can carry several", () => {
  const labels = { name: "labels", kind: "LABELS" };

  expect(fieldsLeftOpen([labels], [{ field: "labels", equals: LABEL_ID }])).toEqual([labels]);
});

it.each<{ name: string; condition: RecordListFilter; chip: FilterChip }>([
  {
    name: "contains",
    condition: { field: "reference", contains: "acme" },
    chip: { field: "reference", operator: "contains", value: "acme" },
  },
  {
    name: "equals",
    condition: { field: "score", equals: 5 },
    chip: { field: "score", operator: "is", value: 5 },
  },
  {
    name: "in",
    condition: { field: "status", in: ["planned", "done"] },
    chip: { field: "status", operator: "isAnyOf", value: ["planned", "done"] },
  },
  {
    name: "notIn",
    condition: { field: "labels", notIn: ["bug", "urgent"] },
    chip: { field: "labels", operator: "notAnyOf", value: ["bug", "urgent"] },
  },
  {
    name: "isMe",
    condition: { field: "owner", isMe: true },
    chip: { field: "owner", operator: "isMe", value: null },
  },
  {
    name: "from and to",
    condition: { field: "date", from: "2026-01-01", to: "2026-02-01" },
    chip: { field: "date", operator: "between", value: ["2026-01-01", "2026-02-01"] },
  },
  {
    name: "from",
    condition: { field: "date", from: "2026-01-01" },
    chip: { field: "date", operator: "atLeast", value: "2026-01-01" },
  },
  {
    name: "to",
    condition: { field: "date", to: "2026-02-01" },
    chip: { field: "date", operator: "atMost", value: "2026-02-01" },
  },
  {
    name: "to with a null from",
    condition: { field: "date", from: null, to: "2026-02-01" },
    chip: { field: "date", operator: "atMost", value: "2026-02-01" },
  },
  {
    name: "an empty value",
    condition: { field: "reference", isEmpty: true },
    chip: { field: "reference", operator: "isEmpty", value: null },
  },
  {
    name: "a filled value",
    condition: { field: "reference", isEmpty: false },
    chip: { field: "reference", operator: "isNotEmpty", value: null },
  },
])("turns a $name condition into its chip", ({ condition, chip }) => {
  expect(viewChipsOf([condition], fields)).toEqual({ chips: [chip], hidden: [] });
});

it("shows a person condition on me as a chip", () => {
  const mine: RecordListFilter = { field: "owner", isMe: true };

  expect(viewChipsOf([mine], fields).chips).toEqual([
    { field: "owner", operator: "isMe", value: null },
  ]);
});

it.each<{ name: string; condition: RecordListFilter; chip: FilterChip }>([
  {
    name: "a choice's equality",
    condition: { field: "status", equals: "planned" },
    chip: { field: "status", operator: "isAnyOf", value: ["planned"] },
  },
  {
    name: "a person's equality",
    condition: { field: "owner", equals: OWNER_ID },
    chip: { field: "owner", operator: "isAnyOf", value: [OWNER_ID] },
  },
  {
    name: "a number's single value",
    condition: { field: "score", in: [5] },
    chip: { field: "score", operator: "is", value: 5 },
  },
])("turns $name into the chip its field offers", ({ condition, chip }) => {
  expect(viewChipsOf([condition], fields)).toEqual({ chips: [chip], hidden: [] });
});

it.each<{ name: string; condition: RecordListFilter }>([
  { name: "a value the field does not take", condition: { field: "owner", equals: "everyone" } },
  { name: "an unknown field", condition: { field: "truck", equals: "truck-1" } },
  { name: "a field with no chip", condition: { field: "notes", equals: "urgent" } },
  { name: "a date the chips cannot show", condition: { field: "date", from: "$today" } },
  {
    name: "two conditions on one field",
    condition: { field: "status", equals: "planned", contains: "plan" },
  },
  { name: "a number's several values", condition: { field: "score", in: [5, 7] } },
  { name: "an empty list", condition: { field: "status", in: [] } },
  { name: "a text field's equality", condition: { field: "reference", equals: "acme" } },
])("keeps $name hidden", ({ condition }) => {
  expect(viewChipsOf([condition], fields)).toEqual({ chips: [], hidden: [condition] });
});

it("splits a view's conditions into the chips it can show and the rest", () => {
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const shown: RecordListFilter = { field: "status", equals: "planned" };

  expect(viewChipsOf([shown, hidden], fields)).toEqual({
    chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
    hidden: [hidden],
  });
});

it("hides a range chip whose field keeps another condition hidden, as Overdue before today does", () => {
  const before: RecordListFilter = { field: "date", from: null, to: "2026-12-19" };
  const notToday: RecordListFilter = { field: "date", notIn: ["2026-12-19"] };
  const shown: RecordListFilter = { field: "status", in: ["planned"] };

  expect(viewChipsOf([shown, before, notToday], fields)).toEqual({
    chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
    hidden: [before, notToday],
  });
});

it("shows an empty notIn condition as an empty notAnyOf chip", () => {
  const condition: RecordListFilter = { field: "status", notIn: [] };

  expect(viewChipsOf([condition], fields)).toEqual({
    chips: [{ field: "status", operator: "notAnyOf", value: [] }],
    hidden: [],
  });
});

it("shows a declared labels exclusion whose id differs in case as a lowercase chip", () => {
  const condition: RecordListFilter = { field: "labels", notIn: [LABEL_ID.toUpperCase()] };

  expect(viewChipsOf([condition], fields)).toEqual({
    chips: [{ field: "labels", operator: "notAnyOf", value: [LABEL_ID] }],
    hidden: [],
  });
});

it("keeps a choice condition with an uppercase option key hidden", () => {
  const condition: RecordListFilter = { field: "status", equals: "PLANNED" };

  expect(viewChipsOf([condition], fields)).toEqual({ chips: [], hidden: [condition] });
});

const fields = [
  { name: "reference", label: "Reference", kind: "text" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "done", label: "Done" },
    ],
  },
  { name: "owner", label: "Owner", kind: "person" },
  { name: "date", label: "Date", kind: "date" },
  { name: "score", label: "Score", kind: "number" },
  {
    name: "labels",
    label: "Labels",
    kind: "labels",
    options: [
      { id: "bug", label: "Bug" },
      { id: "urgent", label: "Urgent" },
      { id: LABEL_ID, label: "Escalated" },
    ],
  },
] as const;
