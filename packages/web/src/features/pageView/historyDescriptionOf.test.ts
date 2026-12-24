import { expect, it } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import { historyDescriptionOf } from "./historyDescriptionOf";

const type = {
  recordType: "acme.example.Item",
  label: "Item",
  labelPlural: "Items",
  canCreate: false,
  canImport: false,
  titleField: "reference",
  fields: [
    {
      name: "status",
      label: "Item status",
      kind: "CHOICE",
      filterable: false,
      sortable: false,
      searchable: false,
      groupable: false,
      formula: null,
      to: null,
      required: false,
      default: null,
      currency: null,
      anyCurrency: false,
      shownWhen: null,
      pastTone: null,
      options: [{ id: "in_progress", label: "In progress", tone: null, icon: null }],
    },
  ],
} satisfies RecordListTypeQuery["recordTypes"][number];

const today = "2026-12-11";

it("describes the title and port fields used by history", () => {
  expect(historyDescriptionOf(type, today)).toMatchObject({
    titleField: "reference",
    fields: [{ key: "status", label: "Item status", editor: "text" }],
  });
});

it("shows a choice's label", () => {
  expect(historyDescriptionOf(type, today).fields[0]!.format("in_progress")).toBe("In progress");
});

it("shows the stored id for an unknown choice", () => {
  expect(historyDescriptionOf(type, today).fields[0]!.format("retired")).toBe("retired");
});

it.for([
  { kind: "DATE", stored: "2026-12-08", shown: "Tue 8 Dec" },
  { kind: "DATE", stored: "2025-12-08", shown: "8 Dec 2025" },
  { kind: "DATE", stored: "TBD", shown: "TBD" },
  { kind: "DATE", stored: "2026-02-30", shown: "2026-02-30" },
  { kind: "BOOLEAN", stored: "true", shown: "Yes" },
  { kind: "BOOLEAN", stored: "false", shown: "No" },
  { kind: "BOOLEAN", stored: "pending", shown: "pending" },
  { kind: "TEXT", stored: "JOB-14", shown: "JOB-14" },
  { kind: "MONEY", stored: "£186.40", shown: "£186.40" },
] as const)("shows a stored $kind value of $stored as $shown", ({ kind, stored, shown }) => {
  const field = {
    name: "value",
    label: "Value",
    kind,
    filterable: false,
    sortable: false,
    searchable: false,
    groupable: false,
    formula: null,
    to: null,
    required: false,
    default: null,
    currency: null,
    anyCurrency: false,
    shownWhen: null,
    pastTone: null,
    options: [],
  };
  expect(historyDescriptionOf({ ...type, fields: [field] }, today).fields[0]!.format(stored)).toBe(
    shown,
  );
});

const dateTimeField: RecordListTypeQuery["recordTypes"][number]["fields"][number] = {
  name: "value",
  label: "Value",
  kind: "DATETIME",
  filterable: false,
  sortable: true,
  searchable: false,
  groupable: false,
  formula: null,
  to: null,
  required: false,
  default: null,
  currency: null,
  anyCurrency: false,
  shownWhen: null,
  pastTone: null,
  options: [],
};

it("formats a date-time with its exact instant", () => {
  const instant = new Date(2026, 11, 15, 14, 32).toISOString();

  expect(
    historyDescriptionOf({ ...type, fields: [dateTimeField] }, today).fields[0]!.format(instant),
  ).toBe("15 Dec 2026, 14:32");
});

it("keeps invalid stored date-time text unchanged", () => {
  const description = historyDescriptionOf({ ...type, fields: [dateTimeField] }, today);

  expect(description.fields[0]!.format("TBD")).toBe("TBD");
  expect(description.fields[0]!.format("2026-02-30T14:32:00.000Z")).toBe(
    "2026-02-30T14:32:00.000Z",
  );
});
