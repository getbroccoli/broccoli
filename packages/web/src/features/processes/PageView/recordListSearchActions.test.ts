import { expect, it } from "vitest";

import type { ListSearch } from "./listQueryOf";
import { recordListSearchActions } from "./recordListSearchActions";

it("clears the word search and resets paging", () => {
  const calls = actionsOf({ view: "planned-jobs", columns: ["reference"] });

  calls.actions.clear();

  expect(calls.after).toEqual([null]);
  expect(calls.patch).toEqual([{ q: undefined }]);
});

it("removes chips and toolbar filters when there is no filter-free view", () => {
  const calls = actionsOf({ view: "planned-jobs", columns: ["reference"] });

  calls.actions.showAll();

  expect(calls.after).toEqual([null]);
  expect(calls.patch).toEqual([{ chips: [], filter: undefined }]);
});

it("keeps the open filter-free view and drops its layout overrides", () => {
  const calls = actionsOf({
    view: "all-jobs",
    filterFreeView: "all-jobs",
    columns: ["reference", "date"],
    sort: { key: "date", direction: "desc" },
    group: { name: "status" },
  });

  calls.actions.showAll();

  expect(calls.after).toEqual([null]);
  expect(calls.patch).toEqual([{ view: "all-jobs", chips: undefined, filter: undefined }]);
});

it.for<{ name: string; sort?: Query["sort"]; order?: Query["order"]; expected: string }>([
  { name: "query.sort descending", sort: { key: "date", direction: "desc" }, expected: "-date" },
  { name: "query.sort ascending", sort: { key: "date", direction: "asc" }, expected: "date" },
  {
    name: "query.sort over query.order",
    sort: { key: "date", direction: "asc" },
    order: { field: "reference", direction: "DESC" },
    expected: "date",
  },
  {
    name: "query.order descending",
    order: { field: "reference", direction: "DESC" },
    expected: "-reference",
  },
  {
    name: "query.order ascending",
    order: { field: "reference", direction: "ASC" },
    expected: "reference",
  },
  { name: "no sort or order", expected: "" },
])("sends $name as the filter-free view's sort", ({ sort, order, expected }) => {
  const query: Query = {
    view: "planned-jobs",
    filterFreeView: "all-jobs",
    columns: ["reference", "date"],
    group: { name: "status" },
  };
  if (sort) query.sort = sort;
  if (order) query.order = order;
  const calls = actionsOf(query);

  calls.actions.showAll();

  expect(calls.after).toEqual([null]);
  expect(calls.patch).toEqual([
    {
      view: "all-jobs",
      chips: undefined,
      filter: undefined,
      sort: expected,
      columns: ["reference", "date"],
      group: "status",
    },
  ]);
});

it("forces no explicit sort and no grouping when the query has neither", () => {
  const calls = actionsOf({
    view: "planned-jobs",
    filterFreeView: "all-jobs",
    columns: ["reference"],
  });

  calls.actions.showAll();

  expect(calls.after).toEqual([null]);
  expect(calls.patch).toEqual([
    {
      view: "all-jobs",
      chips: undefined,
      filter: undefined,
      sort: "",
      columns: ["reference"],
      group: "",
    },
  ]);
});

type Query = Parameters<typeof recordListSearchActions>[0];

function actionsOf(query: Query) {
  const after: (string | null)[] = [];
  const patch: ListSearch[] = [];
  const actions = recordListSearchActions(query, {
    setAfter: (next) => {
      after.push(next);
    },
    changeSearch: (next) => {
      patch.push(next);
    },
  });
  return { actions, after, patch };
}
