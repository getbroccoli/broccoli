import { expect, it } from "vitest";

import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import {
  builtInListViewSlugs,
  type DeclaredListView,
  type ListViewRow,
  resolveListViewTabs,
  savedListViewSlug,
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

it("makes a saved view's slug from its id", () => {
  expect(savedListViewSlug("view-1")).toBe("saved-view-1");
});

it("lists declared module and edited built-in slugs for restore, excluding own views", () => {
  const declared: DeclaredListView[] = [{ name: "All jobs" }, { name: "Planned jobs" }];
  const row = { listId: LIST_ID, basedOn: null, hidden: false, chips: [], layout: null };
  const rows: ListViewRow[] = [
    { ...row, id: "view-1", builtIn: "planned-jobs", name: "My planned", position: 1 },
    { ...row, id: "view-2", builtIn: null, name: "Mine", position: 2 },
  ];

  expect(builtInListViewSlugs(declared, rows)).toEqual([
    "all-jobs",
    "planned-jobs",
    "saved-view-1",
  ]);
});

it("keeps untouched module views in declared order with their name, slug and target", () => {
  const declared: DeclaredListView[] = [
    { name: "All jobs", columns: ["reference", "status"] },
    { name: "Planned jobs", order: { field: "date", direction: "DESC" } },
  ];

  const tabs = resolveListViewTabs(declared, [], chipFields, false);

  expect(tabs).toEqual([
    {
      slug: "all-jobs",
      name: "All jobs",
      own: false,
      target: { builtIn: "all-jobs" },
      declared: declared[0],
      row: undefined,
      columns: ["reference", "status"],
      order: undefined,
      hidden: [],
      chips: [],
      conditions: [],
    },
    {
      slug: "planned-jobs",
      name: "Planned jobs",
      own: false,
      target: { builtIn: "planned-jobs" },
      declared: declared[1],
      row: undefined,
      columns: undefined,
      order: { field: "date", direction: "DESC" },
      hidden: [],
      chips: [],
      conditions: [],
    },
  ]);
});

it("shows an untouched module view's chips and keeps its declared conditions", () => {
  const shown: RecordListFilter = { field: "status", equals: "planned" };
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const declared: DeclaredListView[] = [{ name: "Planned jobs", filter: [shown, hidden] }];

  const [tab] = resolveListViewTabs(declared, [], chipFields, false);

  expect(tab).toMatchObject({
    chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
    hidden: [hidden],
    conditions: [shown, hidden],
  });
});

it("empties an untouched module view's conditions with a filter bar", () => {
  const shown: RecordListFilter = { field: "status", equals: "planned" };
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const declared: DeclaredListView[] = [{ name: "Planned jobs", filter: [shown, hidden] }];

  const [tab] = resolveListViewTabs(declared, [], chipFields, true);

  expect(tab).toMatchObject({
    chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
    hidden: [hidden],
    conditions: [],
  });
});

it("lets an edited module view override its name and chips while keeping its declared columns and order", () => {
  const hiddenText: RecordListFilter = { field: "notes", equals: "urgent" };
  const hiddenMulti: RecordListFilter = {
    field: "status",
    equals: "active",
    contains: "act",
  };
  const declared: DeclaredListView[] = [
    {
      name: "Planned jobs",
      filter: [{ field: "status", equals: "planned" }, hiddenText, hiddenMulti],
      columns: ["reference", "date"],
      order: { field: "reference", direction: "ASC" },
    },
  ];
  const rowChips: FilterChip[] = [
    { field: "status", operator: "notAnyOf", value: ["completed"] },
    { field: "date", operator: "atLeast", value: "2026-01-01" },
  ];
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: "planned-jobs",
    basedOn: null,
    name: "My planned",
    hidden: false,
    chips: rowChips,
    position: 1,
    layout: null,
  };

  const [tab] = resolveListViewTabs(declared, [row], chipFields, false);

  expect(tab).toEqual({
    slug: "planned-jobs",
    name: "My planned",
    own: false,
    target: { builtIn: "planned-jobs" },
    declared: declared[0],
    row,
    columns: ["reference", "date"],
    order: { field: "reference", direction: "ASC" },
    hidden: [hiddenText, hiddenMulti],
    chips: rowChips,
    conditions: [
      hiddenText,
      hiddenMulti,
      { field: "status", notIn: ["completed"] },
      { field: "date", from: "2026-01-01" },
    ],
  });
});

it("empties an edited module view's conditions with a filter bar", () => {
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const declared: DeclaredListView[] = [
    {
      name: "Planned jobs",
      filter: [{ field: "status", equals: "planned" }, hidden],
    },
  ];
  const rowChips: FilterChip[] = [{ field: "status", operator: "notAnyOf", value: ["completed"] }];
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: "planned-jobs",
    basedOn: null,
    name: "My planned",
    hidden: false,
    chips: rowChips,
    position: 1,
    layout: null,
  };

  const [tab] = resolveListViewTabs(declared, [row], chipFields, true);

  expect(tab).toMatchObject({
    chips: rowChips,
    hidden: [hidden],
    conditions: [],
  });
});

it("omits a module view's tab when its row is hidden", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: "planned-jobs",
    basedOn: null,
    name: "My planned",
    hidden: true,
    chips: null,
    position: 1,
    layout: null,
  };

  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }, { name: "Planned jobs" }],
    [row],
    chipFields,
    false,
  );

  expect(tabs.map(({ slug }) => slug)).toEqual(["all-jobs"]);
});

it("shows a visible orphaned built-in row as an own tab", () => {
  const row: ListViewRow = {
    id: "view-2",
    listId: LIST_ID,
    builtIn: "removed-view",
    basedOn: null,
    name: null,
    hidden: false,
    chips: [],
    position: 1,
    layout: null,
  };

  const tabs = resolveListViewTabs([{ name: "All jobs" }], [row], chipFields, false);

  expect(tabs).toEqual([
    expect.objectContaining({
      slug: "all-jobs",
      name: "All jobs",
      own: false,
      target: { builtIn: "all-jobs" },
    }),
    {
      slug: "saved-view-2",
      name: "",
      own: true,
      target: { id: "view-2" },
      declared: undefined,
      row,
      columns: undefined,
      order: undefined,
      hidden: [],
      chips: [],
      conditions: [],
    },
  ]);
});

it("keeps own views in row order after module tabs and drops unavailable row chips", () => {
  const notAnyOf: FilterChip = { field: "status", operator: "notAnyOf", value: ["completed"] };
  const isAnyOf: FilterChip = { field: "status", operator: "isAnyOf", value: ["planned"] };
  const rows: ListViewRow[] = [
    {
      id: "a",
      listId: LIST_ID,
      builtIn: null,
      basedOn: null,
      name: "First",
      hidden: false,
      chips: [
        notAnyOf,
        { field: "missing", operator: "contains", value: "x" },
        { field: "status", operator: "like", value: "planned" },
        { field: "status", operator: "isAnyOf", value: ["removed"] },
      ],
      position: 1,
      layout: null,
    },
    {
      id: "b",
      listId: LIST_ID,
      builtIn: null,
      basedOn: null,
      name: "Second",
      hidden: false,
      chips: [isAnyOf],
      position: 2,
      layout: null,
    },
  ];

  const tabs = resolveListViewTabs(
    [{ name: "All jobs" }, { name: "Planned jobs" }],
    rows,
    chipFields,
    true,
  );

  expect(tabs.map(({ slug }) => slug)).toEqual(["all-jobs", "planned-jobs", "saved-a", "saved-b"]);
  const first = tabs.find(({ slug }) => slug === "saved-a")!;
  expect(first).toMatchObject({
    name: "First",
    own: true,
    target: { id: "a" },
    declared: undefined,
    columns: undefined,
    order: undefined,
    hidden: [],
  });
  expect(first.chips).toEqual([notAnyOf]);
  expect(tabs.find(({ slug }) => slug === "saved-b")?.chips).toEqual([isAnyOf]);
});
