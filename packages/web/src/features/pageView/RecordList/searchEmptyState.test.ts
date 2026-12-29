import { expect, it } from "vitest";

import type { FilterChip } from "@getbroccoli/web-sdk/ui";

import {
  searchEmptyStateOf,
  type SearchEmptyField,
  type SearchEmptyInput,
} from "./searchEmptyState";

const sam = "00000000-0000-4000-8000-000000000001";
const ben = "00000000-0000-4000-8000-000000000002";
const missing = "00000000-0000-4000-8000-000000000003";
const people = new Map([
  [sam, "Sam"],
  [ben, "Ben"],
]);

it("names the records and search when no view is open", () => {
  const state = searchEmptyStateOf(input({ query: "urgent" }));

  expect(state).toEqual({ title: "No items match “urgent”", clearSearch: "Clear search" });
  expect(state.detail).toBeUndefined();
  expect(state.searchAll).toBeUndefined();
});

it("names the open view and omits filters when none apply", () => {
  const state = searchEmptyStateOf(input({ viewName: "My items", query: "issue 12" }));

  expect(state).toEqual({
    title: "No items in My items match “issue 12”",
    clearSearch: "Clear search",
  });
  expect(state.detail).toBeUndefined();
  expect(state.searchAll).toBeUndefined();
});

it("explains the view's filters and offers to search all records", () => {
  const state = searchEmptyStateOf(
    input({
      labelPlural: "Issues",
      viewName: "My issues",
      query: "issue 12",
      filters: [
        { field: "assignee", operator: "isMe", value: null },
        { field: "status", operator: "isAnyOf", value: ["planned", "active"] },
      ],
    }),
  );

  expect(state).toEqual({
    title: "No issues in My issues match “issue 12”",
    detail: "The view’s filters still apply: Assignee is me and Status is any of Planned, Active.",
    searchAll: "Search all issues",
    clearSearch: "Clear search",
  });
});

it("names the view's filters without offering Search all when it cannot broaden", () => {
  const state = searchEmptyStateOf(
    input({
      labelPlural: "Issues",
      viewName: "My issues",
      query: "issue 12",
      filters: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
      canSearchAll: false,
    }),
  );

  expect(state).toEqual({
    title: "No issues in My issues match “issue 12”",
    detail: "The view’s filters still apply: Status is any of Planned.",
    clearSearch: "Clear search",
  });
});

it("offers Search all without naming filters when a filter-free view can broaden", () => {
  const state = searchEmptyStateOf(
    input({
      labelPlural: "Issues",
      query: "issue 12",
      canSearchAll: true,
    }),
  );

  expect(state).toEqual({
    title: "No issues match “issue 12”",
    searchAll: "Search all issues",
    clearSearch: "Clear search",
  });
});

it.for<{ name: string; filter: FilterChip; description: string }>([
  {
    name: "person is me",
    filter: { field: "assignee", operator: "isMe", value: null },
    description: "Assignee is me",
  },
  {
    name: "person is any of",
    filter: { field: "assignee", operator: "isAnyOf", value: [sam, ben] },
    description: "Assignee is any of Sam, Ben",
  },
  {
    name: "person without a label",
    filter: { field: "assignee", operator: "isAnyOf", value: [missing] },
    description: "Assignee is any of Unavailable",
  },
  {
    name: "choice is any of",
    filter: { field: "status", operator: "isAnyOf", value: ["planned", "active"] },
    description: "Status is any of Planned, Active",
  },
  {
    name: "choice is not any of",
    filter: { field: "status", operator: "notAnyOf", value: ["planned"] },
    description: "Status is not any of Planned",
  },
  {
    name: "labels is any of",
    filter: { field: "tags", operator: "isAnyOf", value: ["bug", "urgent"] },
    description: "Tags is any of Bug, Urgent",
  },
  {
    name: "text contains",
    filter: { field: "reference", operator: "contains", value: "urgent" },
    description: "Reference contains urgent",
  },
  {
    name: "text is empty",
    filter: { field: "reference", operator: "isEmpty", value: null },
    description: "Reference is empty",
  },
  {
    name: "text is not empty",
    filter: { field: "reference", operator: "isNotEmpty", value: null },
    description: "Reference is not empty",
  },
  {
    name: "boolean is yes",
    filter: { field: "done", operator: "is", value: true },
    description: "Done is Yes",
  },
  {
    name: "boolean is no",
    filter: { field: "done", operator: "is", value: false },
    description: "Done is No",
  },
  {
    name: "number is",
    filter: { field: "points", operator: "is", value: 3 },
    description: "Points is 3",
  },
  {
    name: "number at least",
    filter: { field: "points", operator: "atLeast", value: 2 },
    description: "Points at least 2",
  },
  {
    name: "number at most",
    filter: { field: "points", operator: "atMost", value: 7 },
    description: "Points at most 7",
  },
  {
    name: "number between",
    filter: { field: "points", operator: "between", value: [2, 7] },
    description: "Points between 2 – 7",
  },
  {
    name: "date is",
    filter: { field: "due", operator: "is", value: "2026-12-04" },
    description: "Due is 4 Dec 2026",
  },
  {
    name: "date on or after",
    filter: { field: "due", operator: "atLeast", value: "2026-01-01" },
    description: "Due on or after 1 Jan 2026",
  },
  {
    name: "date on or before",
    filter: { field: "due", operator: "atMost", value: "2026-01-31" },
    description: "Due on or before 31 Jan 2026",
  },
  {
    name: "date between",
    filter: { field: "due", operator: "between", value: ["2026-01-01", "2026-01-31"] },
    description: "Due between 1 Jan 2026 – 31 Jan 2026",
  },
])("describes a $name filter", ({ filter, description }) => {
  const state = searchEmptyStateOf(input({ filters: [filter] }));

  expect(state.detail).toBe(`The view’s filters still apply: ${description}.`);
  expect(state.searchAll).toBe("Search all items");
});

const fields: SearchEmptyField[] = [
  { name: "assignee", label: "Assignee", kind: "person" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "active", label: "Active" },
    ],
  },
  {
    name: "tags",
    label: "Tags",
    kind: "labels",
    options: [
      { id: "bug", label: "Bug" },
      { id: "urgent", label: "Urgent" },
    ],
  },
  { name: "reference", label: "Reference", kind: "text" },
  { name: "points", label: "Points", kind: "number" },
  { name: "due", label: "Due", kind: "date" },
  { name: "done", label: "Done", kind: "boolean" },
];

function input(overrides: Partial<SearchEmptyInput>): SearchEmptyInput {
  return {
    labelPlural: "Items",
    query: "urgent",
    filters: [],
    fields,
    personLabel: (id) => people.get(id),
    ...overrides,
  };
}
