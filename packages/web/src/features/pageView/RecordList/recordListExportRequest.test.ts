import { expect, it } from "vitest";

import type { PortFilter, RecordListFilter } from "@getbroccoli/web-sdk/pages";

import {
  filenameOf,
  recordExportErrorKeyOf,
  recordExportRequestOf,
} from "./recordListExportRequest";

it.for<{ name: string; input: RecordListFilter; expected: PortFilter }>([
  {
    name: "membership",
    input: { field: "status", in: ["planned"] },
    expected: { field: "status", inJson: ["planned"] },
  },
  {
    name: "exclusion",
    input: { field: "status", notIn: ["done"] },
    expected: { field: "status", notInJson: ["done"] },
  },
  {
    name: "equality",
    input: { field: "status", equals: "planned" },
    expected: { field: "status", equalsJson: "planned" },
  },
  {
    name: "a range",
    input: { field: "date", from: "2026-01-01", to: "2026-01-31" },
    expected: { field: "date", fromJson: "2026-01-01", toJson: "2026-01-31" },
  },
  {
    name: "a substring",
    input: { field: "reference", contains: "urgent" },
    expected: { field: "reference", contains: "urgent" },
  },
  {
    name: "the caller",
    input: { field: "assignee", isMe: true },
    expected: { field: "assignee", isMe: true },
  },
])("maps a list filter by $name to its port filter", ({ input, expected }) => {
  const request = recordExportRequestOf({
    recordType: "acme.example.Item",
    filter: [input],
    chips: [],
    columns: ["reference"],
  });

  expect(request.filter).toEqual([expected]);
});

it("appends the chips after the mapped list filters in order", () => {
  const request = recordExportRequestOf({
    recordType: "acme.example.Item",
    filter: [
      { field: "status", in: ["planned"] },
      { field: "assignee", isMe: true },
    ],
    chips: [
      { field: "date", fromJson: "2026-01-01" },
      { field: "status", notInJson: ["done"] },
    ],
    columns: ["reference"],
  });

  expect(request.filter).toEqual([
    { field: "status", inJson: ["planned"] },
    { field: "assignee", isMe: true },
    { field: "date", fromJson: "2026-01-01" },
    { field: "status", notInJson: ["done"] },
  ]);
});

it("keeps the list's search, order and columns in the export request", () => {
  const request = recordExportRequestOf({
    recordType: "acme.example.Item",
    filter: [],
    chips: [],
    search: "urgent",
    order: { field: "date", direction: "DESC" },
    columns: ["reference", "status", "createdBy"],
  });

  expect(request).toEqual({
    recordType: "acme.example.Item",
    filter: [],
    search: "urgent",
    order: { field: "date", direction: "DESC" },
    fields: ["reference", "status", "createdBy"],
  });
});

it("leaves search and order out of the export request when the list has none", () => {
  const request = recordExportRequestOf({
    recordType: "acme.example.Item",
    filter: [],
    chips: [],
    columns: ["reference"],
  });

  expect(request).toStrictEqual({
    recordType: "acme.example.Item",
    filter: [],
    fields: ["reference"],
  });
});

it.for<{ header: string | null; name: string | null }>([
  { header: 'attachment; filename="items.csv"', name: "items.csv" },
  { header: "attachment; filename=items.csv", name: "items.csv" },
  { header: "attachment", name: null },
  { header: null, name: null },
])("reads the export filename from $header", ({ header, name }) => {
  expect(filenameOf(header)).toBe(name);
});

it("reports too many rows as the row-limit message", () => {
  expect(recordExportErrorKeyOf("too_many_rows")).toBe("processes.list.exportTooManyRows");
});

it.for(["invalid_input", "forbidden", "unauthenticated", "failed", "", null, undefined])(
  "reports %j as the general export failure",
  (code) => {
    expect(recordExportErrorKeyOf(code)).toBe("processes.list.exportFailed");
  },
);
