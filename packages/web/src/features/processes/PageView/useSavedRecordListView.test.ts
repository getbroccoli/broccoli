import { expect, it } from "vitest";

import type { ListSearch } from "./listQueryOf";
import {
  restoredRecordListSearch,
  savedRecordListSearch,
  savedViewListId,
} from "./useSavedRecordListView";

it("keeps q when saving a list that remembers its search", () => {
  expect(savedRecordListSearch(search, true)).toEqual(search);
});

it("omits q when saving a list that does not remember its search", () => {
  expect(savedRecordListSearch(search, false)).toEqual(withoutQuery);
});

it("keeps q when restoring a list that remembers its search", () => {
  expect(restoredRecordListSearch(search, true)).toEqual(search);
});

it("omits q when restoring a list that does not remember its search", () => {
  expect(restoredRecordListSearch(search, false)).toEqual(withoutQuery);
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
const withoutQuery: ListSearch = {
  view: "open-items",
  sort: "date",
  columns: ["reference", "date"],
  chips: [{ field: "status", operator: "isAnyOf", value: ["planned"] }],
  group: "status",
};
