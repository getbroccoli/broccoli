import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import { fieldFilterOf, type FilterChip, filterChipSchema } from "@getbroccoli/web-sdk/ui";

import type { ListSearch } from "./listQueryOf";
import type { ListViewLayout, UnsavedListView } from "./listViewLayout";
import {
  listViewNameProblem,
  MAX_LIST_VIEW_NAME_LENGTH,
  type ResolvedListView,
} from "./personalListViews";

/** The parts of a list query a view saves. */
export type ShownListView = {
  chips: FilterChip[];
  order?: { field: string; direction: "ASC" | "DESC" };
  columns: readonly string[];
  group?: { name: string };
};

/**
 * The search a view opens with: the address first, then this browser's unsaved changes, then the
 * saved layout. Saved chips and the list's defaults stay for listQueryOf to apply.
 */
export function viewSearchOf(
  search: ListSearch,
  browser: { unsaved?: UnsavedListView; folded?: readonly string[] },
  saved: ListViewLayout | null,
): ListSearch {
  const layout = browser.unsaved ?? saved;
  return {
    ...search,
    chips: search.chips ?? browser.unsaved?.chips ?? undefined,
    sort: search.sort ?? layout?.sort ?? undefined,
    columns: search.columns ?? layout?.columns ?? undefined,
    group: search.group ?? layout?.group ?? undefined,
    folded: Array.isArray(search.folded)
      ? search.folded
      : browser.folded
        ? [...browser.folded]
        : undefined,
  };
}

/** The unsaved changes of a view after a patch; it holds every value, so a removed group or sort stays removed. */
export function changedListView(shown: ListSearch, patch: ListSearch): UnsavedListView {
  const next = { ...shown, ...patch };
  return {
    chips: next.chips ?? null,
    sort: next.sort ?? null,
    group: next.group ?? null,
    columns: next.columns ?? null,
  };
}

/** What the list shows now, as a view saves it. */
export function listViewSettingsOf({ chips, order, columns, group }: ShownListView): {
  chips: FilterChip[];
  layout: { sort: string; group: string; columns: string[] };
} {
  const sort = order ? `${order.direction === "DESC" ? "-" : ""}${order.field}` : "";
  return { chips, layout: { sort, group: group?.name ?? "", columns: [...columns] } };
}

/**
 * What saving a view stores: filters nobody changed stay as stored, shown or not, and a changed
 * one waits until it has a value.
 */
export function savedListViewSettings({
  filterBar,
  openTab,
  query,
  shownSearch,
}: {
  filterBar: boolean;
  openTab: ResolvedListView | undefined;
  query: ShownListView;
  shownSearch: ListSearch;
}) {
  const { layout } = listViewSettingsOf(query);
  if (!filterBar || !Array.isArray(shownSearch.chips)) {
    return { chips: storedChipsOf(openTab), layout };
  }
  return { chips: chipsOf(shownSearch.chips).filter(hasValue), layout };
}

/**
 * The filters after a change on the bar, with those the view holds and the bar did not show, as
 * while labels load or for an inactive field, up to as many as a view can save.
 */
export function withUnshownChips(
  chips: readonly FilterChip[],
  {
    openTab,
    query,
    shownSearch,
  }: {
    openTab: ResolvedListView | undefined;
    query: ShownListView;
    shownSearch: ListSearch;
  },
): FilterChip[] {
  const held = shownSearch.chips ?? storedChipsOf(openTab);
  if (!Array.isArray(held)) return [...chips];
  const shown = new Set(query.chips.map(chipKey));
  const unshown = chipsOf(held).filter((chip) => !shown.has(chipKey(chip)));
  return [...chips, ...unshown].slice(0, MAX_LIST_FILTERS);
}

/** The filters stored for a view, also those the list cannot show now. */
export function storedChipsOf(view: ResolvedListView | undefined): unknown {
  return view?.row?.chips ?? view?.chips ?? [];
}

/** Whether two queries save the same filters, sort, group and columns. */
export function sameListViewSettings(a: ShownListView, b: ShownListView): boolean {
  return settingsKey(a) === settingsKey(b);
}

/** Whether two sets of filters ask the same; one still being added filters nothing. */
export function sameFilters(a: readonly FilterChip[], b: readonly FilterChip[]): boolean {
  return filtersKey(a) === filtersKey(b);
}

/** The first free "… copy" name for a view, cut to the longest name allowed. */
export function copiedListViewName(name: string, takenNames: readonly string[]): string {
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? " copy" : ` copy ${copy}`;
    const cut = name.slice(0, MAX_LIST_VIEW_NAME_LENGTH - suffix.length);
    const candidate = cut.replace(HALF_CHARACTER_AT_END, "") + suffix;
    if (listViewNameProblem(candidate, takenNames) !== "taken") return candidate;
  }
}

/** Whether a filter is complete; one still being added has no value and filters nothing. */
export function hasValue(chip: FilterChip): boolean {
  return fieldFilterOf(chip) !== null;
}

/** What cutting an emoji in two leaves. */
const HALF_CHARACTER_AT_END = /[\uD800-\uDBFF]$/;

function chipsOf(inputs: readonly unknown[]): FilterChip[] {
  return inputs.flatMap((input) => filterChipSchema.safeParse(input).data ?? []);
}

function settingsKey(shown: ShownListView): string {
  const { chips, layout } = listViewSettingsOf(shown);
  return JSON.stringify([filtersKey(chips), layout]);
}

function filtersKey(chips: readonly FilterChip[]): string {
  return JSON.stringify(chips.filter(hasValue).map(chipKey));
}

function chipKey({ field, operator, value }: FilterChip): string {
  return JSON.stringify([field, operator, value]);
}
