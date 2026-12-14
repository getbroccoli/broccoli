import { expect, it } from "vitest";

import { savedViewListId } from "./useSavedRecordListView";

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
