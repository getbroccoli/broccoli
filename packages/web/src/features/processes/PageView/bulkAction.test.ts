import { expect, it } from "vitest";

import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";

import { bulkScopeOf, completeBulkDialog } from "./bulkAction";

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

it("restores the draft with its selection cleared after a successful bulk action", () => {
  const saved = { note: "Keep this note", selectedIds: ["job-1"] };
  let draft = { note: "", selectedIds: ["job-2"] };

  completeBulkDialog(
    () => {
      draft = { ...saved };
    },
    () => {
      draft.selectedIds = [];
    },
  );

  expect(draft).toEqual({ note: saved.note, selectedIds: [] });
});

it("restores the independently saved selection when the dialog is cancelled", () => {
  const savedIds = ["job-1", "job-2"];
  let selectedIds = ["job-3"];

  completeBulkDialog(() => {
    selectedIds = savedIds;
  }, undefined);

  expect(selectedIds).toEqual(savedIds);
});

const planned = { field: "status", equals: "planned" } satisfies RecordListFilter;
const urgent = { field: "reference", contains: "urgent" } satisfies RecordListFilter;
const jobs = { recordType: "job", filter: [planned, urgent] };
