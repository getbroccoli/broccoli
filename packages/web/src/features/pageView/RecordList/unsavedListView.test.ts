import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { expect, it } from "vitest";

import { listQueryOf, type ListSearch } from "./listQueryOf";
import type { ListViewLayout, UnsavedListView } from "./listViewLayout";
import { resolveListViewTabs } from "./personalListViews";
import {
  changedListView,
  copiedListViewName,
  listViewSettingsOf,
  sameListViewSettings,
  savedListViewSettings,
  viewSearchOf,
  withUnshownChips,
} from "./unsavedListView";

const LIST = {
  columns: ["title", "status"],
  optionalColumns: ["owner"],
  order: { field: "title", direction: "ASC" },
  toolbar: true,
  filterBar: true,
  views: [{ name: "All" }],
} satisfies Partial<RecordListProps>;
const FIELDS = ["title", "status", "owner"].map((name) => ({
  name,
  label: name,
  kind: "text" as const,
  sortable: true,
  filterable: true,
  groupable: name === "status",
}));
const CHIP_FIELDS = [
  { name: "title", label: "Title", kind: "text" as const, options: [] },
  { name: "owner", label: "Owner", kind: "text" as const, options: [] },
];
const TITLE_CHIP = { field: "title", operator: "contains" as const, value: "van" };
const OWNER_CHIP = { field: "owner", operator: "contains" as const, value: "Ana" };
const EMPTY_CHIP = { field: "owner", operator: "contains" as const, value: "" };
/** Its field is not one the filter bar offers. */
const LABELS_CHIP = { field: "labels", operator: "isAnyOf" as const, value: ["1"] };
const LAYOUT = { sort: "-status", group: "status", columns: ["title", "owner"] };

it("shows the saved layout of a view", () => {
  const query = queryOf(LAYOUT, {});

  expect(query.order).toEqual({ field: "status", direction: "DESC" });
  expect(query.group?.name).toBe("status");
  expect(query.columns).toEqual(["title", "owner"]);
});

it("ignores a saved sort, group and column whose field is gone", () => {
  const query = queryOf({ sort: "gone", group: "gone", columns: ["title", "gone"] }, {});

  expect(listViewSettingsOf(query)).toEqual({
    chips: [TITLE_CHIP],
    layout: { sort: "title", group: "", columns: ["title"] },
  });
});

it.for<{ reason: string; search: ListSearch }>([
  { reason: "nothing changed", search: {} },
  { reason: "the same values are repeated", search: { sort: "-status", chips: [TITLE_CHIP] } },
  { reason: "only groups are folded", search: { folded: ["status:open"] } },
  { reason: "only words are searched", search: { q: "van" } },
  { reason: "a new filter has no value yet", search: { chips: [TITLE_CHIP, EMPTY_CHIP] } },
])("counts a view as saved when $reason", ({ search }) => {
  expect(sameListViewSettings(queryOf(LAYOUT, search), queryOf(LAYOUT, {}))).toBe(true);
});

it.for<{ reason: string; search: ListSearch }>([
  { reason: "a filter", search: { chips: [OWNER_CHIP] } },
  { reason: "no filters", search: { chips: [] } },
  { reason: "a sort", search: { sort: "title" } },
  { reason: "a group", search: { group: "" } },
  { reason: "a column order", search: { columns: ["owner", "title"] } },
])("counts a view as changed by $reason", ({ search }) => {
  expect(sameListViewSettings(queryOf(LAYOUT, search), queryOf(LAYOUT, {}))).toBe(false);
});

it("keeps the values on screen when one of them changes", () => {
  const onScreen = viewSearchOf({ sort: "title" }, {}, LAYOUT);

  expect(changedListView(onScreen, { group: undefined })).toEqual({
    chips: null,
    sort: "title",
    group: null,
    columns: ["title", "owner"],
  });
});

it("removes a saved group although the address cannot say so", () => {
  const unsaved = changedListView(viewSearchOf({}, {}, LAYOUT), { group: undefined });

  expect(queryOf(LAYOUT, {}, { unsaved }).group).toBeUndefined();
});

it("puts the address before unsaved changes, and those before the saved layout", () => {
  const unsaved = { chips: [OWNER_CHIP], sort: "owner", group: null, columns: null };

  expect(viewSearchOf({ sort: "title" }, { unsaved, folded: ["a"] }, LAYOUT)).toEqual({
    sort: "title",
    chips: [OWNER_CHIP],
    group: undefined,
    columns: undefined,
    folded: ["a"],
  });
});

it("reads what is on screen as the settings to save", () => {
  const query = queryOf(LAYOUT, { sort: "", chips: [OWNER_CHIP] });

  expect(listViewSettingsOf(query)).toEqual({
    chips: [OWNER_CHIP],
    layout: { sort: "", group: "status", columns: ["title", "owner"] },
  });
});

it("saves the stored filters when none changed, also one that cannot be shown now", () => {
  const stored = [TITLE_CHIP, LABELS_CHIP];
  const { query, shownSearch, openTab } = openViewOf({ sort: "title" }, stored);

  expect(savedListViewSettings({ filterBar: true, openTab, query, shownSearch })).toEqual({
    chips: stored,
    layout: { sort: "title", group: "status", columns: ["title", "owner"] },
  });
});

it.for([
  { reason: "changed", chips: [OWNER_CHIP] },
  { reason: "removed", chips: [] },
  { reason: "changed and one has no value yet", chips: [OWNER_CHIP], unfinished: [EMPTY_CHIP] },
])("saves the filters on screen when they were $reason", ({ chips, unfinished = [] }) => {
  const search = { chips: [...chips, ...unfinished] };
  const { query, shownSearch, openTab } = openViewOf(search, [TITLE_CHIP]);

  const saved = savedListViewSettings({ filterBar: true, openTab, query, shownSearch });

  expect(saved.chips).toEqual(chips);
});

it("saves a filter that cannot be shown yet beside a changed one", () => {
  const chips = [OWNER_CHIP, LABELS_CHIP];
  const { query, shownSearch, openTab } = openViewOf({ chips }, [TITLE_CHIP, LABELS_CHIP]);

  const saved = savedListViewSettings({ filterBar: true, openTab, query, shownSearch });

  expect(saved.chips).toEqual(chips);
});

it("keeps a stored filter that cannot be shown yet when another one changes", () => {
  const view = openViewOf({}, [TITLE_CHIP, LABELS_CHIP]);

  expect(withUnshownChips([OWNER_CHIP], view)).toEqual([OWNER_CHIP, LABELS_CHIP]);
});

it("keeps a filter that cannot be shown yet when a second one changes", () => {
  const view = openViewOf({ chips: [OWNER_CHIP, LABELS_CHIP] }, [TITLE_CHIP, LABELS_CHIP]);

  expect(withUnshownChips([], view)).toEqual([LABELS_CHIP]);
});

it("keeps no more filters than a view can save", () => {
  const view = openViewOf({}, [LABELS_CHIP]);
  const full = Array.from({ length: 20 }, () => OWNER_CHIP);

  expect(withUnshownChips(full, view)).toEqual(full);
});

it("does not bring back a stored filter once filters were changed", () => {
  const view = openViewOf({ chips: [] }, [TITLE_CHIP]);

  expect(withUnshownChips([OWNER_CHIP], view)).toEqual([OWNER_CHIP]);
});

it("never cuts an emoji in half in a copy's name", () => {
  const name = `${"a".repeat(54)}\u{1F600}`;

  expect(copiedListViewName(name, [])).toBe(`${"a".repeat(54)} copy`);
});

it.for([
  { taken: ["Mine"], name: "Mine", copy: "Mine copy" },
  { taken: ["Mine", "mine COPY"], name: "Mine", copy: "Mine copy 2" },
  { taken: ["Mine copy", "Mine copy 2"], name: "Mine", copy: "Mine copy 3" },
  { taken: [], name: "a".repeat(60), copy: `${"a".repeat(55)} copy` },
])("names a copy $copy", ({ taken, name, copy }) => {
  expect(copiedListViewName(name, taken)).toBe(copy);
});

function queryOf(
  layout: ListViewLayout,
  search: ListSearch,
  browser: { unsaved?: UnsavedListView } = {},
) {
  return openViewOf(search, [TITLE_CHIP], browser, layout).query;
}

function openViewOf(
  search: ListSearch,
  chips: FilterChip[],
  browser: { unsaved?: UnsavedListView } = {},
  layout: ListViewLayout = LAYOUT,
) {
  const row = {
    id: "1",
    listId: "jobs",
    builtIn: null,
    basedOn: null,
    name: "Mine",
    hidden: false,
    chips,
    layout,
    position: 1,
  };
  const tabs = resolveListViewTabs([], [row], CHIP_FIELDS, true);
  const shownSearch = viewSearchOf(search, browser, layout);
  const query = listQueryOf(shownSearch, LIST, FIELDS, CHIP_FIELDS, { tabs });
  return { query, shownSearch, openTab: tabs[0] };
}
