import {
  MAX_LIST_FILTERS,
  type RecordListFilter,
  type RecordListProps,
  tabSlugOf,
} from "@getbroccoli/web-sdk/pages";

import { openTabOf } from "./openTabOf";
import { viewerFilterOf, type ViewerFilterField } from "./viewerFilterOf";

type List = Pick<
  RecordListProps,
  "columns" | "filter" | "order" | "optionalColumns" | "toolbar" | "views" | "filterBar"
>;
type Field = ViewerFilterField & { sortable: boolean };
export type ListSearch = {
  view?: string;
  sort?: string;
  filter?: RecordListFilter[];
  columns?: string[];
};
type RawSearch = { [K in keyof ListSearch]?: unknown };

/** Resolves the view and the list query, dropping address values this list cannot use. */
export function listQueryOf<F extends Field>(search: RawSearch, list: List, fields: readonly F[]) {
  const views = list.views?.map((view) => ({ ...view, slug: tabSlugOf(view.name) })) ?? [];
  const view = openTabOf(
    search.view,
    views.map(({ slug }) => slug),
  );
  const selected = views.find(({ slug }) => slug === view);
  const defaultColumns = selected?.columns ?? list.columns;
  const baseFilter = [...(list.filter ?? []), ...(selected?.filter ?? [])];
  const defaultOrder = selected?.order ?? list.order;
  const hasToolbar = Boolean(list.toolbar);
  const hasToolbarFilters = hasToolbar && !list.filterBar;
  const hasColumnMenu = hasToolbar && Boolean(list.optionalColumns?.length);
  const availableColumns = [...new Set([...defaultColumns, ...(list.optionalColumns ?? [])])];
  const allowedFields = availableColumns.flatMap(
    (name) => fields.find((field) => field.name === name) ?? [],
  );
  const filterSlots = Math.max(0, MAX_LIST_FILTERS - baseFilter.length);
  const viewerFilter =
    hasToolbarFilters && Array.isArray(search.filter)
      ? viewerFilterOf(search.filter, allowedFields).slice(0, filterSlots)
      : [];
  const columns = hasColumnMenu
    ? columnsOf(
        search.columns,
        allowedFields.map(({ name }) => name),
        defaultColumns,
      )
    : defaultColumns;
  const sort = hasToolbar || views.length ? sortOf(search.sort, allowedFields) : undefined;
  const order = sort
    ? {
        field: sort.key,
        direction: sort.direction === "asc" ? ("ASC" as const) : ("DESC" as const),
      }
    : defaultOrder;
  return {
    views,
    view,
    hasToolbar,
    hasToolbarFilters,
    hasColumnMenu,
    allowedFields,
    defaultColumns,
    columns,
    sort,
    order,
    viewerFilter,
    filterSlots,
    filter: [...baseFilter, ...viewerFilter],
  };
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
