import { expect, it } from "vitest";

import type { ListSearch } from "./listQueryOf";
import { savedViewListId } from "@getbroccoli/web-sdk/pages";
import { savedRecordListSearch } from "./useSavedRecordListView";

it("keeps all of a list's address but its view, which its saved views own", () => {
  expect(savedRecordListSearch(search)).toEqual(withoutView);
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
