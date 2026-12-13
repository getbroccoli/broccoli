import {
  MAX_LIST_FILTERS,
  type RecordListFilter,
  type RecordListProps,
  tabSlugOf,
} from "@getbroccoli/web-sdk/pages";
import {
  filterChipSchema,
  operatorsOf,
  type FilterChip,
  type FilterField,
} from "@getbroccoli/web-sdk/ui";

import { openTabOf } from "./openTabOf";
import { viewerFilterOf, type ViewerFilterField } from "./viewerFilterOf";
import { viewChipsOf } from "./viewChipsOf";

type List = Pick<
  RecordListProps,
  "columns" | "filter" | "order" | "optionalColumns" | "toolbar" | "views" | "filterBar"
>;
type Field = ViewerFilterField & { sortable: boolean };
type View = NonNullable<RecordListProps["views"]>[number] & { slug: string };
export type ListSearch = {
  view?: string;
  sort?: string;
  filter?: RecordListFilter[];
  columns?: string[];
  chips?: FilterChip[];
};
type RawSearch = { [K in keyof ListSearch]?: unknown };

/**
 * Resolves the view, its chips and the list query, dropping address values this list cannot use:
 * a view's conditions the chip bar can show become chips, the rest stay hidden.
 */
export function listQueryOf<F extends Field>(
  search: RawSearch,
  list: List,
  fields: readonly F[],
  chipFields: readonly FilterField[],
) {
  const views: View[] = list.views?.map((view) => ({ ...view, slug: tabSlugOf(view.name) })) ?? [];
  const view = openTabOf(
    search.view,
    views.map(({ slug }) => slug),
  );
  const selected = views.find(({ slug }) => slug === view);
  const viewFilter = selected?.filter ?? [];
  const viewChips = list.filterBar ? viewChipsOf(viewFilter, chipFields) : undefined;
  const baseFilter = [...(list.filter ?? []), ...(viewChips?.hidden ?? viewFilter)];
  const filterSlots = Math.max(0, MAX_LIST_FILTERS - baseFilter.length);
  const chips = viewChips ? chipsOf(search.chips, viewChips.chips, filterSlots, chipFields) : [];
  const toolbar = toolbarQueryOf(search, list, fields, selected, filterSlots);
  return {
    views,
    view,
    chips,
    filterSlots,
    filter: [...baseFilter, ...toolbar.viewerFilter],
    ...toolbar,
  };
}

/** The toolbar's columns and sort, and the viewer's own filters, as the address names them. */
function toolbarQueryOf<F extends Field>(
  search: RawSearch,
  list: List,
  fields: readonly F[],
  selected: View | undefined,
  filterSlots: number,
) {
  const defaultColumns = selected?.columns ?? list.columns;
  const defaultOrder = selected?.order ?? list.order;
  const hasToolbar = Boolean(list.toolbar);
  const hasToolbarFilters = hasToolbar && !list.filterBar;
  const hasColumnMenu = hasToolbar && Boolean(list.optionalColumns?.length);
  const availableColumns = [...new Set([...defaultColumns, ...(list.optionalColumns ?? [])])];
  const allowedFields = availableColumns.flatMap(
    (name) => fields.find((field) => field.name === name) ?? [],
  );
  const viewerFilter =
    hasToolbarFilters && Array.isArray(search.filter)
      ? viewerFilterOf(search.filter, allowedFields).slice(0, filterSlots)
      : [];
  const sort =
    hasToolbar || (list.views?.length ?? 0) > 0 ? sortOf(search.sort, allowedFields) : undefined;
  const order = sort
    ? {
        field: sort.key,
        direction: sort.direction === "asc" ? ("ASC" as const) : ("DESC" as const),
      }
    : defaultOrder;
  return {
    hasToolbar,
    hasToolbarFilters,
    hasColumnMenu,
    allowedFields,
    defaultColumns,
    columns: columnsOf(
      hasColumnMenu ? search.columns : undefined,
      allowedFields.map(({ name }) => name),
      defaultColumns,
    ),
    sort,
    order,
    viewerFilter,
  };
}

/** The chips the address names, or the open view's; only those this list's bar can offer. */
function chipsOf(
  asked: unknown,
  viewChips: readonly FilterChip[],
  filterSlots: number,
  fields: readonly FilterField[],
): FilterChip[] {
  if (!Array.isArray(asked)) return viewChips.slice(0, filterSlots);
  const chips = asked.flatMap((input) => {
    const parsed = filterChipSchema.safeParse(input);
    return parsed.success && offeredBy(parsed.data, fields) ? [parsed.data] : [];
  });
  return chips.slice(0, filterSlots);
}

/**
 * Whether the bar offers this chip on its field. Only the field and operator are checked, so a chip
 * whose labels or options still load stays visible instead of vanishing between two reads.
 */
function offeredBy(chip: FilterChip, fields: readonly FilterField[]): boolean {
  const field = fields.find(({ name }) => name === chip.field);
  return Boolean(field) && operatorsOf(field!.kind).includes(chip.operator);
}

function columnsOf(asked: unknown, available: string[], defaults: string[]): string[] {
  if (!Array.isArray(asked)) return defaults;
  const selected = [
    ...new Set(
      asked.filter((name): name is string => typeof name === "string" && available.includes(name)),
    ),
  ];
  return selected.length > 0 ? selected : defaults;
}

function sortOf(asked: unknown, fields: readonly Field[]) {
  if (typeof asked !== "string") return undefined;
  const descending = asked.startsWith("-");
  const key = descending ? asked.slice(1) : asked;
  if (!fields.some((field) => field.name === key && field.sortable)) return undefined;
  return { key, direction: descending ? ("desc" as const) : ("asc" as const) };
}
