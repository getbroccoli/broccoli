import { expect, it } from "vitest";

import type { FilterField } from "@getbroccoli/web-sdk/ui";

import {
  hasListViewAddressOverrides,
  listViewMemoryAllowed,
  pinnedViewSearch,
  removedListViewSearch,
  resolveOpenListViewSlug,
  stableOpenListViewSlug,
} from "./listViewBrowser";
import { type DeclaredListView, type ListViewRow, resolveListViewTabs } from "./personalListViews";

it("selects the first remaining tab and clears address overrides when the open edited module view is removed", () => {
  const tabs = resolvedTabs();

  const next = removedListViewSearch("open-items", "open-items", tabs);

  expect(next).toEqual({
    view: "all-items",
    sort: undefined,
    filter: undefined,
    columns: undefined,
    chips: undefined,
    group: undefined,
    folded: undefined,
  });
});

it("leaves the address alone when another view is removed", () => {
  const tabs = resolvedTabs();

  const next = removedListViewSearch("all-items", "open-items", tabs);

  expect(next).toBeNull();
});

it("has no address overrides for a plain address or view", () => {
  expect(hasListViewAddressOverrides({})).toBe(false);
  expect(hasListViewAddressOverrides({ view: "all-items" })).toBe(false);
  expect(hasListViewAddressOverrides({ q: "vacation" })).toBe(false);
});

it.for([
  { name: "chips", search: { chips: [] } },
  { name: "filter", search: { filter: [] } },
  { name: "sort", search: { sort: "" } },
  { name: "columns", search: { columns: [] } },
  { name: "group", search: { group: "" } },
  { name: "folded", search: { folded: [] } },
])("detects the $name address override even when empty", ({ search }) => {
  expect(hasListViewAddressOverrides(search)).toBe(true);
});

it("opens the view named in the address over a remembered view", () => {
  const result = resolveOpenListViewSlug({ view: "open-items" }, visibleTabs(), "saved-view-1");

  expect(result).toEqual({ slug: "open-items", fallback: undefined });
});

it("falls back to the first visible tab when the named view is unknown without updating memory", () => {
  const result = resolveOpenListViewSlug({ view: "missing" }, visibleTabs(), "saved-view-1");

  expect(result).toEqual({ slug: "all-items", fallback: undefined });
});

it("opens the first visible tab when the address has an override over a remembered view", () => {
  const result = resolveOpenListViewSlug({ chips: [] }, visibleTabs(), "saved-view-1");

  expect(result).toEqual({ slug: "all-items", fallback: undefined });
});

it.for(["all-items", "saved-view-1"])(
  "restores the remembered %s view on a plain address",
  (remembered) => {
    const result = resolveOpenListViewSlug({}, visibleTabs(), remembered);

    expect(result).toEqual({ slug: remembered, fallback: undefined });
  },
);

it("falls back to the first visible tab and replaces a stale remembered view", () => {
  const result = resolveOpenListViewSlug({}, visibleTabs(), "saved-deleted");

  expect(result).toEqual({ slug: "all-items", fallback: "all-items" });
});

it("clears a stale remembered view when no tabs are visible", () => {
  const result = resolveOpenListViewSlug({}, [], "saved-deleted");

  expect(result).toEqual({ slug: null, fallback: null });
});

it("opens the first visible tab when nothing is remembered", () => {
  const result = resolveOpenListViewSlug({}, visibleTabs(), undefined);

  expect(result).toEqual({ slug: "all-items", fallback: undefined });
});

it("returns no view and no memory change when nothing is remembered and no tabs are visible", () => {
  const result = resolveOpenListViewSlug({}, [], undefined);

  expect(result).toEqual({ slug: null, fallback: undefined });
});

it("allows view memory when enabled, signed in and settled", () => {
  expect(listViewMemoryAllowed(true, "user-1", false, false)).toBe(true);
});

it.for([
  { name: "disabled", enabled: false, userId: "user-1", pending: false, failed: false },
  {
    name: "missing a signed-in user",
    enabled: true,
    userId: undefined,
    pending: false,
    failed: false,
  },
  { name: "pending", enabled: true, userId: "user-1", pending: true, failed: false },
  { name: "failed", enabled: true, userId: "user-1", pending: false, failed: true },
])("disallows view memory when $name", ({ enabled, userId, pending, failed }) => {
  expect(listViewMemoryAllowed(enabled, userId, pending, failed)).toBe(false);
});

it.for([
  { name: "chips", patch: { chips: [] } },
  { name: "sort", patch: { sort: "date" } },
  { name: "group", patch: { group: "status" } },
])("pins the open view when a plain restored view's patch defines $name", ({ patch }) => {
  expect(pinnedViewSearch({}, "saved-view-1", patch)).toEqual({
    ...patch,
    view: "saved-view-1",
  });
});

it("does not pin the open view when the address already names a view", () => {
  const patch = { chips: [] };

  expect(pinnedViewSearch({ view: "planned-jobs" }, "saved-view-1", patch)).toEqual(patch);
});

it("pins the open view when a patch clears the address override of a restored view", () => {
  expect(pinnedViewSearch({ sort: "-date" }, "saved-view-1", { sort: undefined })).toEqual({
    sort: undefined,
    view: "saved-view-1",
  });
});

it("does not pin the open view when no view is open", () => {
  const patch = { chips: [] };

  expect(pinnedViewSearch({}, null, patch)).toEqual(patch);
});

it("does not pin a view when the patch defines no address override", () => {
  expect(pinnedViewSearch({}, "saved-view-1", {})).toStrictEqual({});
  expect(pinnedViewSearch({}, "saved-view-1", { columns: undefined })).toStrictEqual({
    columns: undefined,
  });
});

it("leaves a patch that already includes a view unchanged", () => {
  const patch = { view: "planned-jobs" };

  expect(pinnedViewSearch({}, "saved-view-1", patch)).toStrictEqual(patch);
});

it("leaves a patch with an explicit view and an override unchanged", () => {
  const patch = { view: "planned-jobs", chips: [] };

  expect(pinnedViewSearch({ sort: "-date" }, "saved-view-1", patch)).toStrictEqual(patch);
});

it("keeps a still-visible previous slug when the resolved implicit tab changed", () => {
  expect(stableOpenListViewSlug("all-items", visibleTabs(), "saved-view-1")).toBe("saved-view-1");
});

it("returns an explicit target slug even when the previous fallback slug is still visible", () => {
  expect(stableOpenListViewSlug("saved-view-1", visibleTabs(), "all-items", true)).toBe(
    "saved-view-1",
  );
});

it.for([
  { name: "null", previous: null },
  { name: "undefined", previous: undefined },
  { name: "empty", previous: "" },
  { name: "no longer visible", previous: "saved-deleted" },
])("returns the resolved slug when the previous slug is $name", ({ previous }) => {
  expect(stableOpenListViewSlug("all-items", visibleTabs(), previous)).toBe("all-items");
});

const LIST_ID = "jobs";
const chipFields: FilterField[] = [
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [{ id: "open", label: "Open" }],
  },
];

function resolvedTabs() {
  const declared: DeclaredListView[] = [{ name: "All items" }, { name: "Open items" }];
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: "open-items",
    basedOn: null,
    name: "Edited open",
    hidden: false,
    chips: [],
    position: 1,
    layout: null,
  };
  return resolveListViewTabs(declared, [row], chipFields, false);
}

function visibleTabs() {
  const declared: DeclaredListView[] = [{ name: "All items" }, { name: "Open items" }];
  const row: ListViewRow = {
    id: "view-1",
    listId: LIST_ID,
    builtIn: null,
    basedOn: null,
    name: "Mine",
    hidden: false,
    chips: [],
    position: 1,
    layout: null,
  };
  return resolveListViewTabs(declared, [row], chipFields, false);
}
