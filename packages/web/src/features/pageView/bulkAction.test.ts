import { expect, it } from "vitest";

import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";

import { bulkScopeOf } from "./bulkAction";

it("changes the selection scope when the record type changes", () => {
  expect(bulkScopeOf({ ...jobs, recordType: "truck" })).not.toBe(bulkScopeOf(jobs));
});

it("changes the selection scope when a filter value changes", () => {
  const completed = { ...jobs, filter: [{ ...planned, equals: "completed" }, urgent] };

  expect(bulkScopeOf(completed)).not.toBe(bulkScopeOf(jobs));
});

it("keeps the selection scope when the same conditions appear in another order", () => {
  expect(bulkScopeOf({ ...jobs, filter: [urgent, planned] })).toBe(bulkScopeOf(jobs));
});

it("keeps the selection scope across pages, orders, columns and views with the same filter", () => {
  const first = {
    ...jobs,
    page: 1,
    order: { field: "reference", direction: "ASC" },
    columns: ["reference"],
    view: "summary",
  };
  const next = {
    ...jobs,
    page: 2,
    order: { field: "date", direction: "DESC" },
    columns: ["date"],
    view: "schedule",
  };

  expect(bulkScopeOf(next)).toBe(bulkScopeOf(first));
});

const planned = { field: "status", equals: "planned" } satisfies RecordListFilter;
const urgent = { field: "reference", contains: "urgent" } satisfies RecordListFilter;
const jobs = { recordType: "job", filter: [planned, urgent] };

it("changes the selection scope when a viewer filter chip changes", () => {
  const narrowed = { ...jobs, chips: [{ field: "status", equalsJson: "completed" }] };

  expect(bulkScopeOf(narrowed)).not.toBe(bulkScopeOf(jobs));
});

it("changes the selection scope when the search changes", () => {
  expect(bulkScopeOf({ ...jobs, search: "urgent" })).not.toBe(bulkScopeOf(jobs));
  expect(bulkScopeOf({ ...jobs, search: "urgent" })).not.toBe(
    bulkScopeOf({ ...jobs, search: "overdue" }),
  );
});

it("keeps the selection scope for the same search and reordered filters", () => {
  expect(bulkScopeOf({ ...jobs, filter: [urgent, planned], search: "urgent" })).toBe(
    bulkScopeOf({ ...jobs, search: "urgent" }),
  );
});
