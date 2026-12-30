import { tabSlugOf } from "./tabSlugOf";
import { MAX_LIST_FILTERS, type RecordListFilter, type RecordListProps } from "./pageCatalog";
import {
  fieldFilterOf,
  filterChipSchema,
  isAvailable,
  isOffered,
  type FilterChip,
  type FilterField,
} from "../filters";

import { openTabOf } from "./openTabOf";
import type { ResolvedListView } from "./resolveListViewTabs";
import { searchQueryOf } from "./searchQueryOf";
import { fieldsLeftOpen, viewChipsOf } from "./viewChipsOf";

type List = Pick<
  RecordListProps,
  "columns" | "filter" | "order" | "optionalColumns" | "toolbar" | "views" | "filterBar"
>;
type Field = { name: string; kind?: string; sortable: boolean; groupable?: boolean };
type View = {
  slug: string;
  name: string;
  own?: boolean;
  columns?: string[];
  order?: RecordListProps["order"];
  group?: string;
  filter?: RecordListFilter[];
  hidden?: RecordListFilter[];
  chips?: FilterChip[];
  conditions?: RecordListFilter[];
};
export type ListSearch = {
  q?: string;
  view?: string;
  sort?: string;
  columns?: string[];
  chips?: FilterChip[];
  /** The groupable field the rows are grouped by; empty for none, over the view's own. */
  group?: string;
  /** The ids of the groups the viewer folded. */
  folded?: string[];
};
type RawSearch = { [K in keyof ListSearch]?: unknown };

/** Whether a list shows the filter bar: a toolbar includes it, and `filterBar` gives it alone. */
export function hasFilterBar({
  toolbar,
  filterBar,
}: Pick<RecordListProps, "toolbar" | "filterBar">): boolean {
  return Boolean(toolbar || filterBar);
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
  const filterBar = hasFilterBar(list);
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
    filter: baseFilter,
    ...toolbarQueryOf(search, list, fields, selected, views),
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
    if (hasFilterBar(list)) {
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
  const split = hasFilterBar(list) ? viewChipsOf(viewFilter, chipFields) : undefined;
  return {
    baseFilter: [...(list.filter ?? []), ...(split?.hidden ?? viewFilter)],
    viewChips: split?.chips,
    viewConditions: split?.hidden ?? viewFilter,
  };
}

/** The toolbar's columns, sort and group, as the address names them. */
function toolbarQueryOf<F extends Field>(
  search: RawSearch,
  list: List,
  fields: readonly F[],
  selected: View | undefined,
  views: readonly View[],
) {
  const defaultColumns = selected?.columns ?? list.columns;
  const defaultOrder = selected?.order ?? list.order;
  const hasToolbar = Boolean(list.toolbar);
  const hasColumnMenu = hasToolbar && Boolean(list.optionalColumns?.length);
  // An own view may use what a built-in one offered, also after that one is hidden.
  const offering = [...views, ...(list.views ?? [])];
  const availableColumns = availableColumnsOf(list, defaultColumns, offering);
  const allowedFields = availableColumns.flatMap(
    (name) => fields.find((field) => field.name === name) ?? [],
  );
  const sortFields = sortFieldsOf(fields, allowedFields, offering);
  const readsSort = hasToolbar || views.length > 0;
  const explicitNoSort = hasFilterBar(list) && search.sort === "";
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
    hasColumnMenu,
    allowedFields,
    defaultColumns,
    columns: toolbarColumnsOf(search, hasToolbar, hasColumnMenu, allowedFields, defaultColumns),
    sort,
    order,
    ...groupQueryOf(search, fieldsLeftOpen(fields, list.filter), hasToolbar, selected?.group),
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
 * The fields a toolbar may group by, the groupable field the address or else the view names (one no
 * longer groupable is dropped, as a sort is) and the groups the viewer folded. A field the list's own
 * filter holds to one value would make one group, so it is not among `fields`.
 */
function groupQueryOf<F extends Field>(
  search: RawSearch,
  fields: readonly F[],
  hasToolbar: boolean,
  viewGroup: string | undefined,
) {
  const groupFields = hasToolbar ? fields.filter(({ groupable }) => groupable) : [];
  const asked = typeof search.group === "string" ? search.group : viewGroup;
  return {
    groupFields,
    group: groupFields.find(({ name }) => name === asked),
    /** The address value for no group: empty when the view would otherwise group by its own. */
    noGroup: viewGroup === undefined ? undefined : "",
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
