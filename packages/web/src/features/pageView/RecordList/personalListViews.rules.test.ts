import { expect, it } from "vitest";

import type { FilterField } from "@getbroccoli/web-sdk/ui";

import {
  canDeleteListView,
  canRestoreBuiltInListViews,
  type ListViewRow,
  listViewNameProblem,
  resolveListViewTabs,
  splitListViewTabs,
} from "./personalListViews";

const LIST_ID = "jobs";
const chipFields: FilterField[] = [
  { name: "reference", label: "Reference", kind: "text" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "completed", label: "Completed" },
      { id: "active", label: "Active" },
    ],
  },
  { name: "date", label: "Date", kind: "date" },
  { name: "notes", label: "Notes", kind: "text" },
];

it("splits four own views into three shown tabs and the rest under more", () => {
  const rows = Array.from({ length: 4 }, (_, index): ListViewRow => ({
    id: `view-${index + 1}`,
    listId: LIST_ID,
    builtIn: null,
    basedOn: null,
    name: `View ${index + 1}`,
    hidden: false,
    chips: [],
    position: index + 1,
    layout: null,
  }));
  const tabs = resolveListViewTabs([{ name: "All jobs" }], rows, chipFields, false);

  const { builtIn, own, more } = splitListViewTabs(tabs);

  expect([...builtIn, ...own].map(({ slug }) => slug)).toEqual([
    "all-jobs",
    "saved-view-1",
    "saved-view-2",
    "saved-view-3",
  ]);
  expect(more.map(({ slug }) => slug)).toEqual(["saved-view-4"]);
});

it("splits three own views with nothing under more", () => {
  const rows = Array.from({ length: 3 }, (_, index): ListViewRow => ({
    id: `view-${index + 1}`,
    listId: LIST_ID,
    builtIn: null,
    basedOn: null,
    name: `View ${index + 1}`,
    hidden: false,
    chips: [],
    position: index + 1,
    layout: null,
  }));
  const tabs = resolveListViewTabs([{ name: "All jobs" }], rows, chipFields, false);

  const { builtIn, own, more } = splitListViewTabs(tabs);

  expect([...builtIn, ...own].map(({ slug }) => slug)).toEqual([
    "all-jobs",
    "saved-view-1",
    "saved-view-2",
    "saved-view-3",
  ]);
  expect(more).toEqual([]);
});

it("ignores a hidden orphaned built-in row", () => {
  const row: ListViewRow = {
    id: "view-3",
    listId: LIST_ID,
    builtIn: "removed-view",
    basedOn: null,
    name: "Old",
    hidden: true,
    chips: null,
    position: 1,
    layout: null,
  };

  const tabs = resolveListViewTabs([{ name: "All jobs" }], [row], chipFields, false);

  expect(tabs.map(({ slug }) => slug)).toEqual(["all-jobs"]);
});

it("allows deleting a list view only when there is more than one tab", () => {
  const one = resolveListViewTabs([{ name: "All jobs" }], [], chipFields, false);
  const two = resolveListViewTabs(
    [{ name: "All jobs" }, { name: "Planned jobs" }],
    [],
    chipFields,
    false,
  );

  expect(canDeleteListView([])).toBe(false);
  expect(canDeleteListView(one)).toBe(false);
  expect(canDeleteListView(two)).toBe(true);
});

it("offers restore when any row is a built-in view", () => {
  const own: ListViewRow = {
    id: "a",
    listId: LIST_ID,
    builtIn: null,
    basedOn: null,
    name: "Mine",
    hidden: false,
    chips: [],
    position: 1,
    layout: null,
  };
  const hiddenBuiltIn: ListViewRow = {
    id: "b",
    listId: LIST_ID,
    builtIn: "planned-jobs",
    basedOn: null,
    name: null,
    hidden: true,
    chips: null,
    position: 2,
    layout: null,
  };
  const orphaned: ListViewRow = {
    id: "c",
    listId: LIST_ID,
    builtIn: "removed-view",
    basedOn: null,
    name: "Old",
    hidden: false,
    chips: [],
    position: 3,
    layout: null,
  };

  expect(canRestoreBuiltInListViews([])).toBe(false);
  expect(canRestoreBuiltInListViews([own])).toBe(false);
  expect(canRestoreBuiltInListViews([own, hiddenBuiltIn])).toBe(true);
  expect(canRestoreBuiltInListViews([own, orphaned])).toBe(true);
});

it.each([
  { raw: "   ", taken: [], problem: "empty" },
  { raw: "  Mine  ", taken: ["Other"], problem: null },
  { raw: "a".repeat(61), taken: [], problem: "too_long" },
  { raw: "a".repeat(60), taken: [], problem: null },
  { raw: "  mInE  ", taken: [" Mine "], problem: "taken" },
  { raw: "Other", taken: ["Mine"], problem: null },
] as const)("finds the name problem for $raw against $taken", ({ raw, taken, problem }) => {
  expect(listViewNameProblem(raw, taken)).toBe(problem);
});
