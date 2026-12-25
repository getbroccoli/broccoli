import { expect, it } from "vitest";

import type { FilterField } from "@getbroccoli/web-sdk/ui";

import {
  copiedViewOrigin,
  type DeclaredListView,
  type ListViewRow,
  resolveListViewTabs,
} from "./personalListViews";

const chipFields: FilterField[] = [
  { name: "returnBy", label: "Return by", kind: "date" },
  { name: "holder", label: "Holder", kind: "person" },
];
const beforeToday = [
  { field: "returnBy", from: null, to: "2026-12-25" },
  { field: "returnBy", notIn: ["2026-12-25"] },
];
const declared: DeclaredListView[] = [{ name: "All" }, { name: "Overdue", filter: beforeToday }];
const copy: ListViewRow = {
  id: "view-1",
  listId: "assets",
  builtIn: null,
  basedOn: "overdue",
  name: "Overdue copy",
  hidden: false,
  chips: [{ field: "holder", operator: "isMe", value: null }],
  position: 1,
  layout: null,
};

it("keeps the conditions a filter bar cannot show in a copy of a module view", () => {
  const tabs = resolveListViewTabs(declared, [copy], chipFields, true);

  expect(tabs.at(-1)).toMatchObject({ name: "Overdue copy", own: true, hidden: beforeToday });
});

it("leaves a filter whose label was deleted out of a copy", () => {
  const labels: FilterField = { name: "labels", label: "Labels", kind: "labels", options: [] };
  const urgent: DeclaredListView = {
    name: "Overdue",
    filter: [{ field: "labels", in: ["01a2aaaa-0000-7000-8000-000000000001"] }],
  };

  const tabs = resolveListViewTabs([urgent], [copy], [...chipFields, labels], true);

  expect(tabs.at(-1)?.hidden).toEqual([]);
});

it("lists a copy without a filter bar by the module view's conditions and its own", () => {
  const tabs = resolveListViewTabs(declared, [copy], chipFields, false);

  expect(tabs.at(-1)?.conditions).toEqual([...beforeToday, { field: "holder", isMe: true }]);
});

it.for([
  { view: "a module view", slug: "overdue", origin: "overdue" },
  { view: "a copy", slug: "saved-view-1", origin: "overdue" },
  { view: "a view copied from none", slug: "saved-view-2", origin: undefined },
])("bases a copy of $view on the module view it came from", ({ slug, origin }) => {
  const own: ListViewRow = { ...copy, id: "view-2", name: "Mine", basedOn: null };
  const tabs = resolveListViewTabs(declared, [copy, own], chipFields, true);

  expect(copiedViewOrigin(tabs.find((tab) => tab.slug === slug)!)).toBe(origin);
});
