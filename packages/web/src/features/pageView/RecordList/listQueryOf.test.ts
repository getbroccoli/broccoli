/* eslint-disable max-lines -- Keep the list query cases on the shared list fixtures. */
import { expect, it } from "vitest";

import type { RecordListFilter, RecordListProps } from "@getbroccoli/web-sdk/pages";
import { fieldFilterOf, type FilterChip, type FilterField } from "@getbroccoli/web-sdk/ui";

import { listQueryOf, toggledColumns, totalMembershipOf } from "./listQueryOf";

it("opens the view with the requested slug", () => {
  expect(listQueryOf({ view: "planned-jobs" }, list, fields, chipFields).view).toBe("planned-jobs");
});

it.each([undefined, "missing"])("opens the first view for ?view=%s", (view) => {
  expect(listQueryOf({ view }, list, fields, chipFields).view).toBe("all-jobs");
});

it("returns null when the list has no views", () => {
  const withoutViews = { columns: ["reference"] };

  expect(listQueryOf({ view: "planned-jobs" }, withoutViews, fields, chipFields).view).toBeNull();
});

it("combines the list, view and viewer conditions in that order", () => {
  const search = { view: "planned-jobs", filter: [viewerCondition] };

  expect(listQueryOf(search, list, fields, chipFields).filter).toEqual([
    listCondition,
    viewCondition,
    viewerCondition,
  ]);
});

it("shows a filter bar's view condition as its chip and keeps the list's own condition hidden", () => {
  const query = listQueryOf(
    { view: "planned-jobs" },
    { ...list, filterBar: true as const },
    fields,
    chipFields,
  );

  expect(query.chips).toEqual([{ field: "status", operator: "isAnyOf", value: ["planned"] }]);
  expect(query.filter).toEqual([listCondition]);
  expect(query.filterSlots).toBe(19);
  expect(query.hasToolbarFilters).toBe(false);
  expect(query.hasColumnMenu).toBe(true);
});

it("opens a filter bar's view chips when the address names none", () => {
  const query = listQueryOf({ view: "planned-jobs" }, filteredList, fields, chipFields);

  expect(query.chips).toEqual([{ field: "status", operator: "isAnyOf", value: ["planned"] }]);
});

it("keeps the chips the address names, also when the open view has its own", () => {
  const search = { view: "planned-jobs", chips: [chips[0]] };

  expect(listQueryOf(search, filteredList, fields, chipFields).chips).toEqual([chips[0]]);
});

it("keeps no chips for an empty chip list in the address", () => {
  const search = { view: "planned-jobs", chips: [] };

  expect(listQueryOf(search, filteredList, fields, chipFields).chips).toEqual([]);
});

it("round-trips a notAnyOf chip in a filter bar view's address", () => {
  const notAnyOf: FilterChip = { field: "status", operator: "notAnyOf", value: ["planned"] };

  const query = listQueryOf(
    { view: "planned-jobs", chips: [notAnyOf] },
    filteredList,
    fields,
    chipFields,
  );

  expect(query.chips).toEqual([notAnyOf]);
  expect(query.filterSlots).toBe(19);
});

it("drops a notAnyOf chip on a text field that does not offer it", () => {
  const notAnyOf: FilterChip = { field: "notes", operator: "notAnyOf", value: ["urgent"] };
  const textChipFields: FilterField[] = [
    ...chipFields,
    { name: "notes", label: "Notes", kind: "text" },
  ];

  expect(listQueryOf({ chips: [notAnyOf] }, filteredList, fields, textChipFields).chips).toEqual(
    [],
  );
});

it("drops malformed chips, chips on other fields and chips the field's kind does not offer", () => {
  const search = {
    chips: [
      chips[0],
      { field: "status" },
      { field: "notes", operator: "contains", value: "x" },
      { field: "status", operator: "is", value: "planned" },
    ],
  };

  expect(listQueryOf(search, filteredList, fields, chipFields).chips).toEqual([chips[0]]);
});

it("names a filter bar view's chips as the search filters", () => {
  const query = listQueryOf({ view: "planned-jobs" }, filteredList, fields, chipFields);

  expect(query.searchFilters).toEqual([
    { field: "status", operator: "isAnyOf", value: ["planned"] },
  ]);
});

it("leaves incomplete filter bar chips out of the search filters", () => {
  const search = {
    view: "all-jobs",
    chips: [
      chips[0],
      { field: "status", operator: "isAnyOf", value: [] },
      { field: "reference", operator: "contains", value: "" },
    ],
  };

  const query = listQueryOf(search, filteredList, fields, chipFields);

  expect(query.chips).toEqual(search.chips);
  expect(query.searchFilters).toEqual([chips[0]]);
});

it("leaves unavailable filter bar chips out of the search filters", () => {
  const search = {
    view: "all-jobs",
    chips: [
      chips[0],
      { field: "status", operator: "isAnyOf", value: ["retired"] },
      { field: "status", operator: "isAnyOf", value: [] },
    ],
  };

  const query = listQueryOf(search, filteredList, fields, chipFields);

  expect(query.chips).toEqual(search.chips);
  expect(query.searchFilters).toEqual([chips[0]]);
  expect(query.searchCanBroaden).toBe(true);
});

it("has no search filters without a filter bar", () => {
  const query = listQueryOf(
    { view: "planned-jobs", filter: [viewerCondition] },
    list,
    fields,
    chipFields,
  );

  expect(query.searchFilters).toEqual([]);
});

it("counts a view's hidden conditions against the filter slots", () => {
  const hidden: RecordListFilter = { field: "status", equals: { $state: "state" } };
  const recent = { name: "Recent", filter: [hidden] };

  const query = listQueryOf(
    { view: "recent" },
    { ...filteredList, views: [recent] },
    fields,
    chipFields,
  );

  expect(query.filter).toEqual([listCondition, hidden]);
  expect(query.filterSlots).toBe(18);
});

it("drops the chips beyond the free filter slots", () => {
  const full: RecordListFilter[] = Array.from({ length: 20 }, (_, index) => ({
    field: "reference",
    contains: `note ${index}`,
  }));

  const query = listQueryOf(
    { chips: [chips[0]] },
    { ...filteredList, filter: full },
    fields,
    chipFields,
  );

  expect(query.filterSlots).toBe(0);
  expect(query.chips).toEqual([]);
});

it.each([
  ["date", "ASC"],
  ["-date", "DESC"],
])("sorts by %s in %s order from the address", (sort, direction) => {
  expect(listQueryOf({ view: "planned-jobs", sort }, list, fields, chipFields).order).toEqual({
    field: "date",
    direction,
  });
});

it.each([
  ["status", "status"],
  ["date", undefined],
  ["missing", undefined],
])("groups by ?group=%s only when the field is groupable", (group, expected) => {
  expect(listQueryOf({ group }, list, fields, chipFields).group?.name).toBe(expected);
});

it("does not group a list without a toolbar", () => {
  const plain = { ...list, toolbar: false };
  expect(listQueryOf({ group: "status" }, plain, fields, chipFields).group).toBeUndefined();
});

it.each([undefined, "-notes"])("keeps the view's order for ?sort=%s", (sort) => {
  expect(listQueryOf({ view: "planned-jobs", sort }, list, fields, chipFields).order).toEqual(
    viewOrder,
  );
});

it("accepts a sort by a view's declared order field even when no column shows it", () => {
  const ordered = {
    ...list,
    optionalColumns: undefined,
    views: [
      { name: "All jobs" },
      {
        name: "By date",
        columns: ["reference", "status"],
        order: { field: "date", direction: "ASC" as const },
      },
    ],
  };

  const query = listQueryOf({ view: "by-date", sort: "date" }, ordered, fields, chipFields);

  expect(query.sort).toEqual({ key: "date", direction: "asc" });
  expect(query.order).toEqual({ field: "date", direction: "ASC" });
});

it("clears the order for an empty sort on a filterBar list", () => {
  expect(
    listQueryOf({ view: "all-jobs", sort: "" }, filteredList, fields, chipFields).order,
  ).toBeUndefined();
});

it("keeps a view's declared order for an empty sort without a filter bar", () => {
  expect(listQueryOf({ view: "planned-jobs", sort: "" }, list, fields, chipFields).order).toEqual(
    viewOrder,
  );
});

it("uses the list's order when the view has none", () => {
  expect(listQueryOf({ view: "all-jobs" }, list, fields, chipFields).order).toEqual(listOrder);
});

it("keeps only the selected view and optional columns named in the address", () => {
  const search = { view: "planned-jobs", columns: ["notes", "date", "status", "missing"] };

  expect(listQueryOf(search, list, fields, chipFields).columns).toEqual(["notes", "date"]);
});

it.for([undefined, [], ["missing"], "reference"])(
  "uses the view's columns when the address has no usable columns: %j",
  (columns) => {
    expect(
      listQueryOf({ view: "planned-jobs", columns }, list, fields, chipFields).columns,
    ).toEqual(["reference", "date"]);
  },
);

it("uses the list's columns when the view has none", () => {
  expect(listQueryOf({ view: "all-jobs" }, list, fields, chipFields).columns).toEqual([
    "reference",
    "status",
  ]);
});

it("lets the address reorder a list without a column menu but not hide its columns", () => {
  const withoutMenu = { ...list, optionalColumns: undefined };

  expect(listQueryOf({ columns: ["status"] }, withoutMenu, fields, chipFields).columns).toEqual([
    "status",
    "reference",
  ]);
});

it("accepts another view's columns on a list without a column menu", () => {
  const withoutMenu = { ...list, optionalColumns: undefined };

  expect(
    listQueryOf(
      { view: "all-jobs", columns: ["reference", "date"] },
      withoutMenu,
      fields,
      chipFields,
    ).columns,
  ).toEqual(["reference", "date"]);
});

it("keeps the columns of a list without a toolbar, as the address's order belongs to the page's toolbar list", () => {
  const plain = { ...list, toolbar: false, optionalColumns: undefined };

  expect(listQueryOf({ columns: ["status"] }, plain, fields, chipFields).columns).toEqual([
    "reference",
    "status",
  ]);
});

it("allows selecting from the list's columns when the view has none", () => {
  const search = { view: "all-jobs", columns: ["status", "missing", "notes"] };

  expect(listQueryOf(search, list, fields, chipFields).columns).toEqual(["status", "notes"]);
});

it("keeps only well-formed viewer conditions on supported filterable fields", () => {
  const filter = [
    viewerCondition,
    { field: "notes", contains: "urgent" },
    { field: "truck", equals: "truck-1" },
    { field: "description", contains: "urgent" },
    { field: "reference", contains: 42 },
    { field: "reference" },
    { field: "missing", contains: "urgent" },
    null,
  ];

  expect(listQueryOf({ filter }, list, fields, chipFields).viewerFilter).toEqual([viewerCondition]);
});

it("returns the trimmed search query", () => {
  expect(listQueryOf({ q: "  urgent\t  two  " }, filteredList, fields, chipFields).search).toBe(
    "urgent\t  two",
  );
});

it("ignores q on a list without a filter bar", () => {
  expect(listQueryOf({ q: "urgent" }, list, fields, chipFields).search).toBeUndefined();
});

it.for([
  { name: "blank", q: "   " },
  { name: "oversized", q: "a".repeat(1001) },
  { name: "too many words", q: Array<string>(11).fill("word").join(" ") },
  { name: "malformed with NUL", q: "a\u0000b" },
  { name: "non-text", q: 42 },
])("returns no search for a $name q", ({ q }) => {
  expect(listQueryOf({ q }, filteredList, fields, chipFields).search).toBeUndefined();
});

it.for([
  { name: "a view's applied chips", search: { view: "planned-jobs" } },
  {
    name: "the address's applied chips",
    search: {
      view: "all-jobs",
      chips: [{ field: "reference", operator: "contains", value: "urgent" }],
    },
  },
])("broadens $name through a filter-free view", ({ search }) => {
  expect(listQueryOf(search, filteredList, fields, chipFields).searchCanBroaden).toBe(true);
});

it("broadens a filter bar view's hidden conditions when another filter-free view exists", () => {
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const views = [{ name: "Busy jobs", filter: [hidden] }, { name: "All jobs" }];

  const query = listQueryOf({}, { ...filteredList, views }, fields, chipFields);

  expect(query.searchCanBroaden).toBe(true);
  expect(query.searchFilters).toEqual([]);
});

it("cannot broaden with only unavailable or incomplete filter bar chips", () => {
  const search = {
    view: "all-jobs",
    chips: [
      { field: "status", operator: "isAnyOf", value: ["retired"] },
      { field: "status", operator: "isAnyOf", value: [] },
    ],
  };

  const query = listQueryOf(search, filteredList, fields, chipFields);

  expect(query.searchFilters).toEqual([]);
  expect(query.searchCanBroaden).toBe(false);
});

it("cannot broaden a hidden view condition when every view filters", () => {
  const hidden: RecordListFilter = { field: "notes", equals: "urgent" };
  const views = [{ name: "Busy jobs", filter: [hidden] }];

  expect(listQueryOf({}, { ...filteredList, views }, fields, chipFields).searchCanBroaden).toBe(
    false,
  );
});

it("cannot broaden a list without a filter bar", () => {
  expect(listQueryOf({ view: "planned-jobs" }, list, fields, chipFields).searchCanBroaden).toBe(
    false,
  );
});

it("names the open view", () => {
  expect(listQueryOf({ view: "planned-jobs" }, list, fields, chipFields).viewName).toBe(
    "Planned jobs",
  );
  expect(listQueryOf({ view: "missing" }, list, fields, chipFields).viewName).toBe("All jobs");
  expect(listQueryOf({}, { columns: ["reference"] }, fields, chipFields).viewName).toBeUndefined();
});

it("returns the slug of the first view with no filters", () => {
  const views = [
    { name: "Busy jobs", filter: [viewCondition] },
    { name: "Empty filter jobs", filter: [] },
    { name: "All jobs" },
  ];

  expect(listQueryOf({}, { ...list, views }, fields, chipFields).filterFreeView).toBe(
    "empty-filter-jobs",
  );
});

it("returns no filter-free view when every view filters", () => {
  const views = [{ name: "Busy jobs", filter: [viewCondition] }];

  expect(listQueryOf({}, { ...list, views }, fields, chipFields).filterFreeView).toBeUndefined();
});

type Order = NonNullable<RecordListProps["order"]>;

const listCondition: RecordListFilter = { field: "status", in: ["planned", "completed"] };
const viewCondition: RecordListFilter = { field: "status", equals: "planned" };
const viewerCondition: RecordListFilter = { field: "reference", contains: "urgent" };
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

it("keeps the dragged order when a column is hidden or shown again", () => {
  const defaults = ["title", "status"];

  expect(toggledColumns(["date", "title", "status"], "title", defaults)).toEqual([
    "date",
    "status",
  ]);
  expect(toggledColumns(["date", "status"], "title", defaults)).toEqual([
    "date",
    "status",
    "title",
  ]);
});

it("leaves the default columns out of the address", () => {
  expect(toggledColumns(["title"], "status", ["title", "status"])).toBeUndefined();
});

it("gives different total keys for different record types", () => {
  const filter = resolvedTotalFilter({ view: "all-jobs" });

  expect(totalMembershipOf("acme.fleet.Job", filter)).not.toBe(
    totalMembershipOf("acme.fleet.Truck", filter),
  );
});

it("gives different total keys when a different view or viewer filter resolves", () => {
  const all = resolvedTotalFilter({ view: "all-jobs" });
  const planned = resolvedTotalFilter({ view: "planned-jobs" });
  const filtered = resolvedTotalFilter({ view: "all-jobs", filter: [viewerCondition] });

  expect(totalMembershipOf("acme.fleet.Job", planned)).not.toBe(
    totalMembershipOf("acme.fleet.Job", all),
  );
  expect(totalMembershipOf("acme.fleet.Job", filtered)).not.toBe(
    totalMembershipOf("acme.fleet.Job", all),
  );
});

it("gives different total keys when a chip resolves a different filter", () => {
  const viewChips = resolvedTotalFilter({ view: "planned-jobs" }, filteredList);
  const withoutChips = resolvedTotalFilter({ view: "planned-jobs", chips: [] }, filteredList);
  const chosenChip = resolvedTotalFilter({ view: "planned-jobs", chips: [chips[0]] }, filteredList);

  expect(totalMembershipOf("acme.fleet.Job", withoutChips)).not.toBe(
    totalMembershipOf("acme.fleet.Job", viewChips),
  );
  expect(totalMembershipOf("acme.fleet.Job", chosenChip)).not.toBe(
    totalMembershipOf("acme.fleet.Job", viewChips),
  );
});

it("gives the same total key for the same record type and filter", () => {
  const filter = resolvedTotalFilter({ view: "planned-jobs" });
  const copy = JSON.parse(JSON.stringify(filter)) as unknown[];

  expect(totalMembershipOf("acme.fleet.Job", filter)).toBe(
    totalMembershipOf("acme.fleet.Job", copy),
  );
});

it("gives different total keys when the search changes", () => {
  const filter = resolvedTotalFilter({ view: "all-jobs" });

  expect(totalMembershipOf("acme.fleet.Job", filter, "urgent")).not.toBe(
    totalMembershipOf("acme.fleet.Job", filter),
  );
  expect(totalMembershipOf("acme.fleet.Job", filter, "urgent")).not.toBe(
    totalMembershipOf("acme.fleet.Job", filter, "other"),
  );
});

it("gives the same total key for the same search", () => {
  const filter = resolvedTotalFilter({ view: "planned-jobs" });

  expect(totalMembershipOf("acme.fleet.Job", filter, "urgent")).toBe(
    totalMembershipOf("acme.fleet.Job", filter, "urgent"),
  );
});

function resolvedTotalFilter(
  search: Parameters<typeof listQueryOf>[0],
  listProps: Parameters<typeof listQueryOf>[1] = list,
) {
  const query = listQueryOf(search, listProps, fields, chipFields);
  return [...query.filter, ...query.chips.flatMap((chip) => fieldFilterOf(chip) ?? [])];
}
