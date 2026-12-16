import { expect, it } from "vitest";

import type { RecordListFilter, RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { listQueryOf } from "./listQueryOf";
import { mergeListViewSearch } from "./listViewLayout";
import { type DeclaredListView, type ListViewRow, resolveListViewTabs } from "./personalListViews";

type Order = NonNullable<RecordListProps["order"]>;

const listCondition: RecordListFilter = { field: "status", in: ["planned", "completed"] };
const viewCondition: RecordListFilter = { field: "status", equals: "planned" };
const chips: FilterChip[] = [
  { field: "reference", operator: "contains", value: "urgent" },
  { field: "date", operator: "atLeast", value: "2026-01-01" },
];
const listOrder: Order = { field: "date", direction: "DESC" };
const viewOrder: Order = { field: "reference", direction: "ASC" };
const list = {
  toolbar: true,
  columns: ["reference", "status"],
  filter: [listCondition],
  order: listOrder,
  optionalColumns: ["notes"],
  views: [
    { name: "All jobs" },
    {
      name: "Planned jobs",
      filter: [viewCondition],
      order: viewOrder,
      columns: ["reference", "date"],
    },
  ],
};
const filteredList = { ...list, filterBar: true as const };
const fields = [
  { name: "reference", kind: "TEXT", filterable: true, sortable: true },
  { name: "status", kind: "CHOICE", filterable: true, sortable: false, groupable: true },
  { name: "date", kind: "DATE", filterable: true, sortable: true },
  { name: "notes", kind: "TEXT", filterable: false, sortable: false },
  { name: "truck", kind: "LINK", filterable: true, sortable: false },
  { name: "description", kind: "MARKDOWN", filterable: true, sortable: false },
];
const chipFields: FilterField[] = [
  { name: "reference", label: "Reference", kind: "text" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "completed", label: "Completed" },
    ],
  },
  { name: "date", label: "Date", kind: "date" },
];

const personalDeclared: DeclaredListView[] = [
  { name: "All jobs" },
  {
    name: "Planned jobs",
    filter: [viewCondition],
    columns: ["reference", "date"],
    order: viewOrder,
  },
];

it("uses an own view's saved chips when the address has none and lets the address chips win", () => {
  const ownChips: FilterChip[] = [{ field: "status", operator: "isAnyOf", value: ["planned"] }];
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: null,
    name: "Mine",
    hidden: false,
    chips: ownChips,
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, true);

  const saved = listQueryOf({ view: "saved-view-1" }, filteredList, fields, chipFields, { tabs });
  const overridden = listQueryOf(
    { view: "saved-view-1", chips: [chips[0]] },
    filteredList,
    fields,
    chipFields,
    { tabs },
  );

  expect(saved.chips).toEqual(ownChips);
  expect(overridden.chips).toEqual([chips[0]]);
});

it("keeps an edited module view's declared hidden conditions and uses its row chips", () => {
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const declared: DeclaredListView[] = [
    { name: "All jobs" },
    {
      name: "Planned jobs",
      filter: [viewCondition, hidden],
      columns: ["reference", "date"],
      order: viewOrder,
    },
  ];
  const rowChips: FilterChip[] = [
    { field: "status", operator: "notAnyOf", value: ["completed"] },
    { field: "date", operator: "atLeast", value: "2026-01-01" },
  ];
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: "planned-jobs",
    name: "My planned",
    hidden: false,
    chips: rowChips,
    position: 1,
  };
  const tabs = resolveListViewTabs(declared, [row], chipFields, true);

  const query = listQueryOf({ view: "planned-jobs" }, filteredList, fields, chipFields, { tabs });

  expect(query.filter).toEqual([listCondition, hidden]);
  expect(query.chips).toEqual(rowChips);
  expect(query.columns).toEqual(["reference", "date"]);
  expect(query.order).toEqual(viewOrder);
});

it("applies a browser layout's sort, columns and group", () => {
  const tabs = resolveListViewTabs(personalDeclared, [], chipFields, false);
  const merged = mergeListViewSearch(
    { view: "planned-jobs" },
    { sort: "-date", columns: ["reference", "date", "notes"], group: "status" },
    undefined,
  );

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.order).toEqual({ field: "date", direction: "DESC" });
  expect(query.columns).toEqual(["reference", "date", "notes"]);
  expect(query.group?.name).toBe("status");
});

it("lets the address's sort, columns and group win over a browser layout", () => {
  const tabs = resolveListViewTabs(personalDeclared, [], chipFields, false);
  const merged = mergeListViewSearch(
    { view: "planned-jobs", sort: "date", columns: ["reference", "notes"], group: "status" },
    { sort: "-date", columns: ["reference", "date", "notes"], group: "notes" },
    undefined,
  );

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.order).toEqual({ field: "date", direction: "ASC" });
  expect(query.columns).toEqual(["reference", "notes"]);
  expect(query.group?.name).toBe("status");
});

it("drops invalid browser layout fields and falls back to a module view's declared order and columns", () => {
  const tabs = resolveListViewTabs(personalDeclared, [], chipFields, false);
  const merged = mergeListViewSearch(
    { view: "planned-jobs" },
    { sort: "-notes", columns: ["truck"], group: "notes" },
    undefined,
  );

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.order).toEqual(viewOrder);
  expect(query.columns).toEqual(["reference", "date"]);
  expect(query.group).toBeUndefined();
});

it("falls back to the list's columns and order for an own view with an invalid browser layout", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: null,
    name: "Mine",
    hidden: false,
    chips: [],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, false);
  const merged = mergeListViewSearch(
    { view: "saved-view-1" },
    { sort: "-notes", columns: ["truck"], group: "notes" },
    undefined,
  );

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.order).toEqual(listOrder);
  expect(query.columns).toEqual(list.columns);
  expect(query.group).toBeUndefined();
});

it("applies browser folded groups when the address has none", () => {
  const tabs = resolveListViewTabs(personalDeclared, [], chipFields, false);
  const merged = mergeListViewSearch({ view: "planned-jobs" }, undefined, ["status:planned"]);

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.folded).toEqual(["status:planned"]);
});

it("lets the address's folded groups win over the browser's", () => {
  const tabs = resolveListViewTabs(personalDeclared, [], chipFields, false);
  const merged = mergeListViewSearch(
    { view: "planned-jobs", folded: ["status:completed"] },
    undefined,
    ["status:planned"],
  );

  const query = listQueryOf(merged, list, fields, chipFields, { tabs });

  expect(query.folded).toEqual(["status:completed"]);
});

it("applies an own view's saved chips as conditions when the list has no filter bar", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: null,
    name: "Mine",
    hidden: false,
    chips: [
      { field: "status", operator: "notAnyOf", value: ["planned"] },
      { field: "date", operator: "atLeast", value: "2026-01-01" },
    ],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, false);

  const query = listQueryOf({ view: "saved-view-1" }, list, fields, chipFields, { tabs });

  expect(query.filter).toEqual([
    listCondition,
    { field: "status", notIn: ["planned"] },
    { field: "date", from: "2026-01-01" },
  ]);
  expect(query.chips).toEqual([]);
});

it("opens a personal tab by slug, else its first tab, or null when there are no tabs", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: null,
    name: "Mine",
    hidden: false,
    chips: [],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, false);
  const withoutPlanned = resolveListViewTabs([{ name: "All jobs" }], [row], chipFields, false);

  expect(listQueryOf({ view: "saved-view-1" }, list, fields, chipFields, { tabs }).view).toBe(
    "saved-view-1",
  );
  expect(listQueryOf({ view: "planned-jobs" }, list, fields, chipFields, { tabs }).view).toBe(
    "planned-jobs",
  );
  expect(
    listQueryOf({ view: "planned-jobs" }, list, fields, chipFields, {
      tabs: withoutPlanned,
    }).view,
  ).toBe("all-jobs");
  expect(listQueryOf({ view: "missing" }, list, fields, chipFields, { tabs }).view).toBe(
    "all-jobs",
  );
  expect(listQueryOf({}, list, fields, chipFields, { tabs: [] }).view).toBeNull();
});

it("keeps an own view's browser layout column and sort declared only by a module view", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: null,
    name: "Mine",
    hidden: false,
    chips: [],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, true);
  const merged = mergeListViewSearch(
    { view: "saved-view-1" },
    { sort: "date", columns: ["reference", "date"], group: null },
    undefined,
  );

  const query = listQueryOf(merged, filteredList, fields, chipFields, { tabs });

  expect(query.order).toEqual({ field: "date", direction: "ASC" });
  expect(query.columns).toEqual(["reference", "date"]);
});

it("returns a renamed personal tab's current name", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: "planned-jobs",
    name: "My planned",
    hidden: false,
    chips: [],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, true);

  const query = listQueryOf({ view: "planned-jobs" }, filteredList, fields, chipFields, { tabs });

  expect(query.viewName).toBe("My planned");
});

it.for([true, false])(
  "returns the first filter-free personal tab with filterBar %s",
  (filterBar) => {
    const declared: DeclaredListView[] = [
      { name: "Busy jobs", filter: [viewCondition] },
      { name: "All jobs" },
    ];
    const tabs = resolveListViewTabs(declared, [], chipFields, filterBar);

    const query = listQueryOf({}, filterBar ? filteredList : list, fields, chipFields, { tabs });

    expect(query.filterFreeView).toBe("all-jobs");
  },
);

it("treats a personal tab with only an incomplete saved chip as filter-free", () => {
  const row: ListViewRow = {
    id: "view-1",
    listId: "jobs",
    builtIn: "all-jobs",
    name: "All jobs",
    hidden: false,
    chips: [{ field: "status", operator: "isAnyOf", value: [] }],
    position: 1,
  };
  const tabs = resolveListViewTabs(personalDeclared, [row], chipFields, true);

  const query = listQueryOf({}, filteredList, fields, chipFields, { tabs });

  expect(query.filterFreeView).toBe("all-jobs");
});
