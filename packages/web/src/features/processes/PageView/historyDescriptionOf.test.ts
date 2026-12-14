import { expect, it } from "vitest";

import type { RecordListTypeQuery } from "@/__generated__/graphql";

import { historyDescriptionOf } from "./historyDescriptionOf";

const type = {
  recordType: "acme.example.Item",
  labelPlural: "Items",
  canCreate: false,
  titleField: "reference",
  fields: [
    {
      name: "status",
      label: "Item status",
      kind: "CHOICE",
      filterable: false,
      sortable: false,
      groupable: false,
      to: null,
      required: false,
      default: null,
      currency: null,
      options: [{ id: "in_progress", label: "In progress", tone: null }],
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
] as const)("shows a stored $kind value of $stored as $shown", ({ kind, stored, shown }) => {
  const field = {
    name: "value",
    label: "Value",
    kind,
    filterable: false,
    sortable: false,
    groupable: false,
    to: null,
    required: false,
    default: null,
    currency: null,
    options: [],
  };
  expect(historyDescriptionOf({ ...type, fields: [field] }, today).fields[0]!.format(stored)).toBe(
    shown,
  );
});
