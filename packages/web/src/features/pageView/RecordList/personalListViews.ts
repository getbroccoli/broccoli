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

import type { ListViewLayout } from "./listViewLayout";
import { viewChipsOf } from "./viewChipsOf";

/** The longest view name the account accepts, trimmed. */
export const MAX_LIST_VIEW_NAME_LENGTH = 60;

/** One row of the account's saved list views for a list. */
export type ListViewRow = {
  id: string;
  listId: string;
  builtIn: string | null;
  /** The module view an own view was copied from, whose conditions the bar cannot show it keeps. */
  basedOn: string | null;
  name: string | null;
  hidden: boolean;
  chips: unknown;
  layout: ListViewLayout | null;
  position: number;
};

/** One module view declared by the page spec. */
export type DeclaredListView = NonNullable<RecordListProps["views"]>[number];

/** Whether saving or deleting this tab names a saved row id or a module view slug. */
export type ListViewTarget = { id: string } | { builtIn: string };

/** A visible tab resolved from the module's views and the person's saved rows. */
export type ResolvedListView = {
  slug: string;
  name: string;
  own: boolean;
  target: ListViewTarget;
  declared: DeclaredListView | undefined;
  row: ListViewRow | undefined;
  columns: string[] | undefined;
  order: RecordListProps["order"] | undefined;
  hidden: RecordListFilter[];
  chips: FilterChip[];
  conditions: RecordListFilter[];
};

/** The address slug of an own view or an orphaned edited built-in row. */
export function savedListViewSlug(id: string): string {
  return `saved-${id}`;
}

/**
 * Resolves the visible tabs: declared module views in order, then own views and orphaned edited
 * built-in rows in row order. Chips the filter bar cannot show become pinned conditions.
 */
export function resolveListViewTabs(
  declared: readonly DeclaredListView[],
  rows: readonly ListViewRow[],
  chipFields: readonly FilterField[],
  filterBar: boolean,
): ResolvedListView[] {
  const declaredBySlug = new Map(declared.map((view) => [tabSlugOf(view.name), view] as const));
  const rowsByBuiltIn = new Map(
    rows.flatMap((row) => (row.builtIn === null ? [] : [[row.builtIn, row] as const])),
  );
  return [
    ...declared.flatMap((view) =>
      moduleTabOf(view, rowsByBuiltIn.get(tabSlugOf(view.name)), chipFields, filterBar),
    ),
    ...rows.flatMap((row) => ownTabOf(row, declaredBySlug, chipFields, filterBar)),
  ];
}

/** Splits tabs for the desktop row: the module's views, the first three own ones, then the rest. */
export function splitListViewTabs(tabs: readonly ResolvedListView[]): {
  builtIn: ResolvedListView[];
  own: ResolvedListView[];
  more: ResolvedListView[];
} {
  const own = tabs.filter((tab) => tab.own);
  return {
    builtIn: tabs.filter((tab) => !tab.own),
    own: own.slice(0, MAX_SHOWN_OWN_VIEWS),
    more: own.slice(MAX_SHOWN_OWN_VIEWS),
  };
}

/** Orders rows by a pending own-view order, dropping gone ids and appending rows not named. */
export function applyListViewOrder(
  rows: readonly ListViewRow[],
  order: readonly string[] | undefined,
): ListViewRow[] {
  if (!order) return [...rows];
  const byId = new Map(rows.map((row) => [row.id, row] as const));
  const ordered: ListViewRow[] = [];
  for (const id of order) {
    const row = byId.get(id);
    if (!row) continue;
    ordered.push(row);
    byId.delete(id);
  }
  for (const row of rows) {
    if (byId.has(row.id)) ordered.push(row);
  }
  return ordered;
}

/** Swaps one id with its neighbor, leaving boundaries and missing ids unchanged. */
export function movedListViewOrder(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** Visible row ids in full tab order: edited built-ins in module order, then own and orphan rows. */
export function reorderListViewIds(tabs: readonly ResolvedListView[]): string[] {
  return tabs.flatMap(({ row }) => (row ? [row.id] : []));
}

/** Visible row ids with own and orphan rows following a queued own-view order. */
export function reorderListViewIdsForOwnOrder(
  tabs: readonly ResolvedListView[],
  ownOrder: readonly string[],
): string[] {
  const ids = reorderListViewIds(tabs);
  const currentOwnIds = tabs.flatMap(({ own, row }) => (own && row ? [row.id] : []));
  const moduleIds = ids.slice(0, ids.length - currentOwnIds.length);
  const currentOwn = new Set(currentOwnIds);
  const seen = new Set<string>();
  const orderedOwn: string[] = [];
  for (const id of ownOrder) {
    if (!currentOwn.has(id) || seen.has(id)) continue;
    seen.add(id);
    orderedOwn.push(id);
  }
  return [...moduleIds, ...orderedOwn, ...currentOwnIds.filter((id) => !seen.has(id))];
}

/** Where the open view sits among the person's own views and which moves are allowed. */
export function listViewMoveState(
  tabs: readonly ResolvedListView[],
  openSlug: string | null,
): { ownCount: number; position: number; canMoveLeft: boolean; canMoveRight: boolean } {
  const own = tabs.filter(({ own: isOwn }) => isOwn);
  const position = own.findIndex(({ slug }) => slug === openSlug) + 1;
  return {
    ownCount: own.length,
    position,
    canMoveLeft: position > 1,
    canMoveRight: position > 0 && position < own.length,
  };
}

/** The module view a copy of this view is based on: the view itself, or the one it was copied from. */
export function copiedViewOrigin(view: ResolvedListView): string | undefined {
  return "builtIn" in view.target ? view.target.builtIn : (view.row?.basedOn ?? undefined);
}

/** Whether a view tab can be deleted, since a list keeps at least one tab. */
export function canDeleteListView(tabs: readonly ResolvedListView[]): boolean {
  return tabs.length > 1;
}

/** Whether any saved row changes or hides a module view, so built-ins can be restored. */
export function canRestoreBuiltInListViews(rows: readonly ListViewRow[]): boolean {
  return rows.some(({ builtIn }) => builtIn !== null);
}

/** The browser slugs restore removes: declared module views and every saved built-in row. */
export function builtInListViewSlugs(
  declared: readonly DeclaredListView[],
  rows: readonly ListViewRow[],
): string[] {
  return [
    ...new Set([
      ...declared.map(({ name }) => tabSlugOf(name)),
      ...rows
        .filter(({ builtIn }) => builtIn !== null)
        .flatMap(({ id, builtIn }) => [builtIn!, savedListViewSlug(id)]),
    ]),
  ];
}

/** Why a typed view name cannot be saved, or null when it can. */
export function listViewNameProblem(
  raw: string,
  takenNames: readonly string[],
): "empty" | "too_long" | "taken" | null {
  const name = raw.trim();
  if (!name) return "empty";
  if (name.length > MAX_LIST_VIEW_NAME_LENGTH) return "too_long";
  const lowered = name.toLowerCase();
  if (takenNames.some((taken) => taken.trim().toLowerCase() === lowered)) return "taken";
  return null;
}

/** The most own view tabs shown beside the module tabs before folding into More. */
const MAX_SHOWN_OWN_VIEWS = 3;

function moduleTabOf(
  view: DeclaredListView,
  row: ListViewRow | undefined,
  chipFields: readonly FilterField[],
  filterBar: boolean,
): ResolvedListView[] {
  if (row?.hidden) return [];
  const slug = tabSlugOf(view.name);
  const split = viewChipsOf(view.filter ?? [], chipFields);
  const chips = row ? validAccountChips(row.chips, chipFields) : split.chips;
  return [
    {
      slug,
      name: row ? (row.name ?? view.name) : view.name,
      own: false,
      target: { builtIn: slug },
      declared: view,
      row,
      columns: view.columns,
      order: view.order,
      hidden: split.hidden,
      chips,
      conditions: filterBar
        ? []
        : row
          ? [...split.hidden, ...recordListFiltersOf(chips)]
          : (view.filter ?? []),
    },
  ];
}

function ownTabOf(
  row: ListViewRow,
  declaredBySlug: ReadonlyMap<string, DeclaredListView>,
  chipFields: readonly FilterField[],
  filterBar: boolean,
): ResolvedListView[] {
  if (row.hidden) return [];
  if (row.builtIn !== null && declaredBySlug.has(row.builtIn)) return [];
  const origin = declaredBySlug.get(row.basedOn ?? "");
  // A filter whose label or option is gone was a chip once, which the person may have removed.
  const { hidden } = viewChipsOf(origin?.filter ?? [], chipFields, isOffered);
  const chips = validAccountChips(row.chips, chipFields);
  return [
    {
      slug: savedListViewSlug(row.id),
      name: row.name ?? "",
      own: true,
      target: { id: row.id },
      declared: undefined,
      row,
      columns: undefined,
      order: undefined,
      hidden,
      chips,
      conditions: filterBar ? [] : [...hidden, ...recordListFiltersOf(chips)],
    },
  ];
}

/** The filter bar's chips for a saved row, dropping malformed or unavailable ones. */
function validAccountChips(chips: unknown, chipFields: readonly FilterField[]): FilterChip[] {
  if (!Array.isArray(chips)) return [];
  return chips.slice(0, MAX_LIST_FILTERS).flatMap((input) => {
    const parsed = filterChipSchema.safeParse(input);
    return parsed.success && isAvailable(parsed.data, chipFields) ? [parsed.data] : [];
  });
}

/** Account chips as the page-spec list conditions they send. */
function recordListFiltersOf(chips: readonly FilterChip[]): RecordListFilter[] {
  return chips.flatMap((chip) => {
    const filter = fieldFilterOf(chip);
    if (!filter) return [];
    return [
      {
        field: filter.field,
        ...(filter.equalsJson !== undefined && { equals: filter.equalsJson }),
        ...(filter.inJson !== undefined && { in: filter.inJson }),
        ...(filter.notInJson !== undefined && { notIn: filter.notInJson }),
        ...(filter.isEmpty !== undefined && { isEmpty: filter.isEmpty }),
        ...(filter.fromJson !== undefined && { from: filter.fromJson }),
        ...(filter.toJson !== undefined && { to: filter.toJson }),
        ...(filter.contains !== undefined && { contains: filter.contains }),
        ...(filter.isMe !== undefined && { isMe: filter.isMe }),
      },
    ];
  });
}
