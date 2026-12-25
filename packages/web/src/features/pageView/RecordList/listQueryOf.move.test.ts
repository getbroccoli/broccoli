import { expect, it } from "vitest";

import type { RecordListFilter, RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip, FilterField } from "@getbroccoli/web-sdk/ui";

import { resolveOpenListViewSlug, stableOpenListViewSlug } from "./listViewBrowser";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import {
  applyListViewOrder,
  type DeclaredListView,
  type ListViewRow,
  movedListViewOrder,
  reorderListViewIds,
  resolveListViewTabs,
} from "./personalListViews";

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

it("keeps the open view, its address overrides and its query when an own view moves", () => {
  const ownChips: FilterChip[] = [{ field: "status", operator: "isAnyOf", value: ["planned"] }];
  const rows: ListViewRow[] = [
    {
      id: "view-1",
      listId: "jobs",
      builtIn: null,
      basedOn: null,
      name: "Mine",
      hidden: false,
      chips: ownChips,
      position: 1,
      layout: null,
    },
    {
      id: "view-2",
      listId: "jobs",
      builtIn: null,
      basedOn: null,
      name: "Other",
      hidden: false,
      chips: [],
      position: 2,
      layout: null,
    },
  ];
  const addressChip = chips[0]!;
  const search: ListSearch = { view: "saved-view-1", chips: [addressChip] };
  const tabs = resolveListViewTabs(personalDeclared, rows, chipFields, true);
  const before = listQueryOf(search, filteredList, fields, chipFields, { tabs });
  const moved = movedListViewOrder(reorderListViewIds(tabs), "view-1", 1);
  const movedTabs = resolveListViewTabs(
    personalDeclared,
    applyListViewOrder(rows, moved),
    chipFields,
    true,
  );

  const after = listQueryOf(search, filteredList, fields, chipFields, { tabs: movedTabs });

  expect(resolveOpenListViewSlug(search, movedTabs, undefined)).toEqual({
    slug: "saved-view-1",
    fallback: undefined,
  });
  expect(after.view).toBe("saved-view-1");
  expect(after.viewName).toBe("Mine");
  expect(after.chips).toEqual([addressChip]);
  expect(after.filter).toEqual(before.filter);
  expect(after.columns).toEqual(before.columns);
  expect(after.order).toEqual(before.order);
  expect(search).toEqual({ view: "saved-view-1", chips: [addressChip] });
});

it("keeps the implicitly selected own view and its query when a reorder makes another tab first", () => {
  const rows: ListViewRow[] = [
    {
      id: "a",
      listId: "jobs",
      builtIn: null,
      basedOn: null,
      name: "A",
      hidden: false,
      chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
      position: 1,
      layout: null,
    },
    {
      id: "b",
      listId: "jobs",
      builtIn: null,
      basedOn: null,
      name: "B",
      hidden: false,
      chips: [{ field: "status", operator: "isAnyOf", value: ["completed"] }],
      position: 2,
      layout: null,
    },
  ];
  const declared: DeclaredListView[] = [];
  const search: ListSearch = {};
  const tabs = resolveListViewTabs(declared, rows, chipFields, true);
  const before = listQueryOf(search, filteredList, fields, chipFields, { tabs });
  const moved = movedListViewOrder(reorderListViewIds(tabs), "a", 1);
  const movedTabs = resolveListViewTabs(
    declared,
    applyListViewOrder(rows, moved),
    chipFields,
    true,
  );
  const resolved = resolveOpenListViewSlug(search, movedTabs, undefined);
  const stable = stableOpenListViewSlug(resolved.slug, movedTabs, tabs[0]!.slug);
  const after = listQueryOf(
    { ...search, view: stable ?? undefined },
    filteredList,
    fields,
    chipFields,
    { tabs: movedTabs },
  );

  expect(before.view).toBe("saved-a");
  expect(resolved).toEqual({ slug: "saved-b", fallback: undefined });
  expect(stable).toBe("saved-a");
  expect(after.view).toBe(before.view);
  expect(after.viewName).toBe(before.viewName);
  expect(after.chips).toEqual(before.chips);
  expect(after.filter).toEqual(before.filter);
  expect(after.columns).toEqual(before.columns);
  expect(after.order).toEqual(before.order);
});
