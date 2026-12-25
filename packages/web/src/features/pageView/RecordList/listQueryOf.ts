import {
  MAX_LIST_FILTERS,
  type RecordListFilter,
  type RecordListProps,
  tabSlugOf,
} from "@getbroccoli/web-sdk/pages";
import {
  fieldFilterOf,
  filterChipSchema,
  isAvailable,
  isOffered,
  type FilterChip,
  type FilterField,
} from "@getbroccoli/web-sdk/ui";

import { openTabOf } from "../openTabOf";
import type { ResolvedListView } from "./personalListViews";
import { searchQueryOf } from "../searchQueryOf";
import { viewerFilterOf, type ViewerFilterField } from "./viewerFilterOf";
import { viewChipsOf } from "./viewChipsOf";

type List = Pick<
  RecordListProps,
  "columns" | "filter" | "order" | "optionalColumns" | "toolbar" | "views" | "filterBar"
>;
type Field = ViewerFilterField & { sortable: boolean; groupable?: boolean };
type View = {
  slug: string;
  name: string;
  own?: boolean;
  columns?: string[];
  order?: RecordListProps["order"];
  filter?: RecordListFilter[];
  hidden?: RecordListFilter[];
  chips?: FilterChip[];
  conditions?: RecordListFilter[];
};
export type ListSearch = {
  q?: string;
  view?: string;
  sort?: string;
  filter?: RecordListFilter[];
  columns?: string[];
  chips?: FilterChip[];
  /** The groupable field the rows are grouped by. */
  group?: string;
  /** The ids of the groups the viewer folded. */
  folded?: string[];
};
type RawSearch = { [K in keyof ListSearch]?: unknown };

/** The membership a list's total belongs to: its record type and resolved view, filter and chip conditions. */
export function totalMembershipOf(
  recordType: string,
  filter: readonly unknown[],
  search?: string,
): string {
  return JSON.stringify([recordType, filter, search ?? null]);
}

/**
 * Resolves the view, its chips and the list query, dropping address values this list cannot use:
 * a view's conditions the chip bar can show become chips, the rest stay hidden.
 */
export function listQueryOf<F extends Field>(
  search: RawSearch,
  list: List,
  fields: readonly F[],
  chipFields: readonly FilterField[],
  personal?: { tabs: readonly ResolvedListView[] },
) {
  const views: View[] = personal
    ? [...personal.tabs]
    : (list.views?.map((view) => ({ ...view, slug: tabSlugOf(view.name) })) ?? []);
  const view = openTabOf(
    search.view,
    views.map(({ slug }) => slug),
  );
  const selected = views.find(({ slug }) => slug === view);
  const { baseFilter, viewChips, viewConditions } = viewFilterOf(
    selected,
    list,
    chipFields,
    personal,
  );
  const filterSlots = Math.max(0, MAX_LIST_FILTERS - baseFilter.length);
  const chips = viewChips ? chipsOf(search.chips, viewChips, filterSlots, chipFields) : [];
  const filterBar = Boolean(list.filterBar);
  const toolbar = toolbarQueryOf(search, list, fields, selected, filterSlots, views);
  const freeView = filterFreeViewOf(views, personal);
  const appliedChips = chips.filter(
    (chip) => isAvailable(chip, chipFields) && fieldFilterOf(chip) !== null,
  );
  const searchFilters = filterBar ? appliedChips : [];
  const searchCanBroaden =
    filterBar &&
    (appliedChips.length > 0 ||
      (freeView !== undefined && freeView !== view && viewConditions.length > 0));
  return {
    views,
    view,
    viewName: selected?.name,
    filterFreeView: freeView,
    search: filterBar ? searchQueryOf(search.q) : undefined,
    searchFilters,
    searchCanBroaden,
    chips,
    filterSlots,
    filter: [...baseFilter, ...toolbar.viewerFilter],
    ...toolbar,
  };
}

/** The first visible view with no filters, which Search all opens when the current view has some. */
function filterFreeViewOf(
  views: readonly View[],
  personal: { tabs: readonly ResolvedListView[] } | undefined,
): string | undefined {
  if (personal) {
    return personal.tabs.find(
      ({ hidden, chips, conditions }) =>
        hidden.length === 0 &&
        conditions.length === 0 &&
        !chips.some((chip) => fieldFilterOf(chip) !== null),
    )?.slug;
  }
  return views.find((view) => (view.filter?.length ?? 0) === 0)?.slug;
}

/** The base conditions and default chips of the open view, whether module-declared or personal. */
function viewFilterOf(
  selected: View | undefined,
  list: List,
  chipFields: readonly FilterField[],
  personal: { tabs: readonly ResolvedListView[] } | undefined,
): {
  baseFilter: RecordListFilter[];
  viewChips: FilterChip[] | undefined;
  viewConditions: RecordListFilter[];
} {
  if (personal) {
    if (list.filterBar) {
      return {
        baseFilter: [...(list.filter ?? []), ...(selected?.hidden ?? [])],
        viewChips: selected?.chips ?? [],
        viewConditions: selected?.hidden ?? [],
      };
    }
    return {
      baseFilter: [...(list.filter ?? []), ...(selected?.conditions ?? [])],
      viewChips: [],
      viewConditions: selected?.conditions ?? [],
    };
  }
  const viewFilter = selected?.filter ?? [];
  const split = list.filterBar ? viewChipsOf(viewFilter, chipFields) : undefined;
  return {
    baseFilter: [...(list.filter ?? []), ...(split?.hidden ?? viewFilter)],
    viewChips: split?.chips,
    viewConditions: split?.hidden ?? viewFilter,
  };
}

/** The toolbar's columns and sort, and the viewer's own filters, as the address names them. */
function toolbarQueryOf<F extends Field>(
  search: RawSearch,
  list: List,
  fields: readonly F[],
  selected: View | undefined,
  filterSlots: number,
  views: readonly View[],
) {
  const defaultColumns = selected?.columns ?? list.columns;
  const defaultOrder = selected?.order ?? list.order;
  const hasToolbar = Boolean(list.toolbar);
  const hasToolbarFilters = hasToolbar && !list.filterBar;
  const hasColumnMenu = hasToolbar && Boolean(list.optionalColumns?.length);
  // An own view may use what a built-in one offered, also after that one is hidden.
  const offering = [...views, ...(list.views ?? [])];
  const availableColumns = availableColumnsOf(list, defaultColumns, offering);
  const allowedFields = availableColumns.flatMap(
    (name) => fields.find((field) => field.name === name) ?? [],
  );
  const sortFields = sortFieldsOf(fields, allowedFields, offering);
  const viewerFilter =
    hasToolbarFilters && Array.isArray(search.filter)
      ? viewerFilterOf(search.filter, allowedFields).slice(0, filterSlots)
      : [];
  const readsSort = hasToolbar || views.length > 0;
  const explicitNoSort =
    Boolean(list.filterBar) && Object.hasOwn(search, "sort") && search.sort === "";
  const sort = readsSort ? sortOf(search.sort, sortFields) : undefined;
  const order = sort
    ? {
        field: sort.key,
        direction: sort.direction === "asc" ? ("ASC" as const) : ("DESC" as const),
      }
    : explicitNoSort
      ? undefined
      : defaultOrder;
  return {
    hasToolbar,
    hasToolbarFilters,
    hasColumnMenu,
    allowedFields,
    defaultColumns,
    columns: toolbarColumnsOf(search, hasToolbar, hasColumnMenu, allowedFields, defaultColumns),
    sort,
    order,
    viewerFilter,
    ...groupQueryOf(search, fields, hasToolbar),
  };
}

function sortFieldsOf<F extends Field>(
  fields: readonly F[],
  allowedFields: readonly F[],
  views: readonly Pick<View, "order">[],
): F[] {
  const viewOrderFields = new Set(views.flatMap((view) => (view.order ? [view.order.field] : [])));
  return [
    ...allowedFields,
    ...fields.filter(
      (field) =>
        viewOrderFields.has(field.name) && !allowedFields.some(({ name }) => name === field.name),
    ),
  ];
}

function toolbarColumnsOf(
  search: RawSearch,
  hasToolbar: boolean,
  hasColumnMenu: boolean,
  allowedFields: readonly Field[],
  defaultColumns: string[],
): string[] {
  if (hasColumnMenu) {
    return columnsOf(
      search.columns,
      allowedFields.map(({ name }) => name),
      defaultColumns,
    );
  }
  if (!hasToolbar) return defaultColumns;
  const asked = columnsOf(
    search.columns,
    allowedFields.map(({ name }) => name),
    defaultColumns,
  );
  // A carried view column may replace defaults; otherwise the address only reorders them.
  if (asked.some((name) => !defaultColumns.includes(name))) return asked;
  return movedColumnsOf(search.columns, defaultColumns);
}

function availableColumnsOf(
  list: List,
  defaultColumns: readonly string[],
  views: readonly Pick<View, "columns">[],
): string[] {
  const viewColumns = views.flatMap((view) => view.columns ?? []);
  return [...new Set([...defaultColumns, ...(list.optionalColumns ?? []), ...viewColumns])];
}

/** Without a column menu the address may only move the list's own columns, never hide one. */
function movedColumnsOf(asked: unknown, defaultColumns: string[]): string[] {
  return [...new Set([...columnsOf(asked, defaultColumns, defaultColumns), ...defaultColumns])];
}

/**
 * The fields a toolbar may group by, the groupable field the address names (one no longer
 * groupable is dropped, as a sort is) and the groups the viewer folded.
 */
function groupQueryOf<F extends Field>(
  search: RawSearch,
  fields: readonly F[],
  hasToolbar: boolean,
) {
  const groupFields = hasToolbar ? fields.filter(({ groupable }) => groupable) : [];
  return {
    groupFields,
    group: groupFields.find(({ name }) => name === search.group),
    folded: Array.isArray(search.folded)
      ? search.folded.filter((id): id is string => typeof id === "string")
      : [],
  };
}

/** The chips the address names, or the open view's, and only those whose field and operator it offers. */
function chipsOf(
  asked: unknown,
  viewChips: readonly FilterChip[],
  filterSlots: number,
  fields: readonly FilterField[],
): FilterChip[] {
  if (!Array.isArray(asked)) return viewChips.slice(0, filterSlots);
  const chips = asked.flatMap((input) => {
    const parsed = filterChipSchema.safeParse(input);
    return parsed.success && isOffered(parsed.data, fields) ? [parsed.data] : [];
  });
  return chips.slice(0, filterSlots);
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

/**
 * The columns after the Columns menu hides or shows one: hidden ones leave the order as it is, a
 * shown one goes last. Undefined when they are the view's defaults, which the address leaves out.
 */
export function toggledColumns(
  columns: readonly string[],
  name: string,
  defaultColumns: readonly string[],
): string[] | undefined {
  const next = columns.includes(name)
    ? columns.filter((column) => column !== name)
    : [...columns, name];
  const isDefault =
    next.length === defaultColumns.length &&
    next.every((column, at) => column === defaultColumns[at]);
  return isDefault ? undefined : next;
}
