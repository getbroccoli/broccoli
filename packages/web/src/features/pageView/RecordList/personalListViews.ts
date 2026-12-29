import {
  tabSlugOf,
  savedListViewSlug,
  type DeclaredListView,
  type ListViewRow,
  type ResolvedListView,
} from "@getbroccoli/web-sdk/pages";
export {
  resolveListViewTabs,
  savedListViewSlug,
  type ListViewTarget,
  type DeclaredListView,
  type ListViewRow,
  type ResolvedListView,
} from "@getbroccoli/web-sdk/pages";

/** The longest view name the account accepts, trimmed. */
export const MAX_LIST_VIEW_NAME_LENGTH = 60;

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
