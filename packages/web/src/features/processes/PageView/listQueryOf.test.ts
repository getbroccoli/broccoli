import { expect, it } from "vitest";

import type { RecordListFilter, RecordListProps } from "@getbroccoli/web-sdk/pages";

import { listQueryOf } from "./listQueryOf";

it("opens the view with the requested slug", () => {
  expect(listQueryOf({ view: "planned-jobs" }, list, fields).view).toBe("planned-jobs");
});

it.each([undefined, "missing"])("opens the first view for ?view=%s", (view) => {
  expect(listQueryOf({ view }, list, fields).view).toBe("all-jobs");
});

it("returns null when the list has no views", () => {
  expect(listQueryOf({ view: "planned-jobs" }, { columns: ["reference"] }, fields).view).toBeNull();
});

it("combines the list, view and viewer conditions in that order", () => {
  const search = { view: "planned-jobs", filter: [viewerCondition] };

  expect(listQueryOf(search, list, fields).filter).toEqual([
    listCondition,
    viewCondition,
    viewerCondition,
  ]);
});

it("keeps the author's conditions and reserves the remaining slots for local chips", () => {
  const search = { view: "planned-jobs", filter: [viewerCondition] };

  const query = listQueryOf(search, { ...list, filterBar: true }, fields);

  expect(query.filter).toEqual([listCondition, viewCondition]);
  expect(query.filterSlots).toBe(18);
  expect(query.hasToolbarFilters).toBe(false);
  expect(query.hasColumnMenu).toBe(true);
});

it.each([
  ["date", "ASC"],
  ["-date", "DESC"],
])("sorts by %s in %s order from the address", (sort, direction) => {
  expect(listQueryOf({ view: "planned-jobs", sort }, list, fields).order).toEqual({
    field: "date",
    direction,
  });
});

it.each([undefined, "-notes"])("keeps the view's order for ?sort=%s", (sort) => {
  expect(listQueryOf({ view: "planned-jobs", sort }, list, fields).order).toEqual(viewOrder);
});

it("uses the list's order when the view has none", () => {
  expect(listQueryOf({ view: "all-jobs" }, list, fields).order).toEqual(listOrder);
});

it("keeps only the selected view and optional columns named in the address", () => {
  const search = { view: "planned-jobs", columns: ["notes", "date", "status", "missing"] };

  expect(listQueryOf(search, list, fields).columns).toEqual(["notes", "date"]);
});

it.for([undefined, [], ["missing"], "reference"])(
  "uses the view's columns when the address has no usable columns: %j",
  (columns) => {
    expect(listQueryOf({ view: "planned-jobs", columns }, list, fields).columns).toEqual([
      "reference",
      "date",
    ]);
  },
);

it("uses the list's columns when the view has none", () => {
  expect(listQueryOf({ view: "all-jobs" }, list, fields).columns).toEqual(["reference", "status"]);
});

it("allows selecting from the list's columns when the view has none", () => {
  const search = { view: "all-jobs", columns: ["status", "missing", "notes"] };

  expect(listQueryOf(search, list, fields).columns).toEqual(["status", "notes"]);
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

  expect(listQueryOf({ filter }, list, fields).viewerFilter).toEqual([viewerCondition]);
});

type Order = NonNullable<RecordListProps["order"]>;

const listCondition: RecordListFilter = { field: "status", in: ["planned", "completed"] };
const viewCondition: RecordListFilter = { field: "status", equals: "planned" };
const viewerCondition: RecordListFilter = { field: "reference", contains: "urgent" };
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
const fields = [
  { name: "reference", kind: "TEXT", filterable: true, sortable: true },
  { name: "status", kind: "CHOICE", filterable: true, sortable: false },
  { name: "date", kind: "DATE", filterable: true, sortable: true },
  { name: "notes", kind: "TEXT", filterable: false, sortable: false },
  { name: "truck", kind: "LINK", filterable: true, sortable: false },
  { name: "description", kind: "MARKDOWN", filterable: true, sortable: false },
];
