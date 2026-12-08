import { expect, it } from "vitest";
import type { RecordListTypeQuery } from "@/__generated__/graphql";
import { fieldLabel } from "@/features/records";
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
      to: null,
      options: [{ id: "in_progress", label: "In progress" }],
    },
  ],
} satisfies RecordListTypeQuery["recordTypes"][number];

it("describes the title and port fields used by history", () => {
  expect(historyDescriptionOf(type)).toMatchObject({
    titleField: "reference",
    fields: [{ key: "status", label: "Item status", editor: "text" }],
  });
});

it("shows a choice's label", () => {
  expect(historyDescriptionOf(type).fields[0]!.format("in_progress")).toBe("In progress");
});

it("shows the stored id for an unknown choice", () => {
  expect(historyDescriptionOf(type).fields[0]!.format("retired")).toBe("retired");
});

it.for([
  { kind: "DATE", stored: "2026-12-08", shown: "08/12/2026" },
  { kind: "DATE", stored: "TBD", shown: "TBD" },
  { kind: "DATE", stored: "2026-02-30", shown: "2026-02-30" },
  { kind: "BOOLEAN", stored: "true", shown: "Yes" },
  { kind: "BOOLEAN", stored: "false", shown: "No" },
  { kind: "BOOLEAN", stored: "pending", shown: "pending" },
  { kind: "TEXT", stored: "JOB-14", shown: "JOB-14" },
] as const)("shows a stored $kind value of $stored as $shown", ({ kind, stored, shown }) => {
  const field = { name: "value", label: "Value", kind, to: null, options: [] };
  expect(historyDescriptionOf({ ...type, fields: [field] }).fields[0]!.format(stored)).toBe(shown);
});

it("names an undescribed history field in sentence case", () => {
  expect(fieldLabel(historyDescriptionOf(type), "previousAssignee")).toBe("Previous assignee");
});
