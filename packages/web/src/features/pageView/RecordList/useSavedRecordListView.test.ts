import { expect, it } from "vitest";

import type { ListSearch } from "./listQueryOf";
import {
  restoredRecordListSearch,
  savedRecordListSearch,
  savedViewListId,
} from "./useSavedRecordListView";

it("keeps q when saving a list that remembers its search", () => {
  expect(savedRecordListSearch(search, true)).toEqual(withoutView);
});

it("omits q when saving a list that does not remember its search", () => {
  expect(savedRecordListSearch(search, false)).toEqual(withoutQuery);
});

it("keeps q when restoring a list that remembers its search", () => {
  expect(restoredRecordListSearch(search, true)).toEqual(withoutView);
});

it("omits q when restoring a list that does not remember its search", () => {
  expect(restoredRecordListSearch(search, false)).toEqual(withoutQuery);
});

it("omits view when saving a list that does not own saved views", () => {
  expect(savedRecordListSearch(search, true)).not.toHaveProperty("view");
});

it("omits view when restoring a list that does not own saved views", () => {
  expect(restoredRecordListSearch(search, true)).not.toHaveProperty("view");
});

it("shares one saved view by the page's pattern", () => {
  expect(
    savedViewListId(
      { moduleId: "acme.example", path: "/projects/:project/items" },
      "/projects/1/items",
      "acme.example.Item",
    ),
  ).toBe("page:acme.example:/projects/:project/items:acme.example.Item");
});

it("keeps one saved view per address outside an app page", () => {
  expect(savedViewListId(null, "/people", "employee")).toBe("page:/people:employee");
});

const search: ListSearch = {
  q: "issue 12",
  view: "open-items",
  sort: "date",
  columns: ["reference", "date"],
  chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
  group: "status",
};
const withoutView: ListSearch = {
  q: "issue 12",
  sort: "date",
  columns: ["reference", "date"],
  chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
  group: "status",
};
const withoutQuery: ListSearch = {
  sort: "date",
  columns: ["reference", "date"],
  chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
  group: "status",
};
