import type { ApolloCache } from "@getbroccoli/web-sdk/data";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";

import {
  cachedListViewIdsKey,
  forgetSavedListViews,
  rememberReorderedListViews,
  replaceSavedListViews,
} from "../cache";
import {
  applyListViewOrder,
  type DeclaredListView,
  listViewMoveState,
  type ListViewRow,
  movedListViewOrder,
  reorderListViewIdsForOwnOrder,
  resolveListViewTabs,
  type ResolvedListView,
} from "./personalListViews";
import { useReorderQueue, useReorderSaver } from "./useListViewReorderQueue";

type Input = {
  enabled: boolean;
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  rows: readonly ListViewRow[];
  declared: readonly DeclaredListView[];
  chipFields: readonly FilterField[];
  filterBar: boolean;
  reconcileViews: () => Promise<readonly ListViewRow[] | null>;
};

type OrderState = {
  identity: string;
  pendingOrder?: string[];
  status: string;
};

type BaseContext = {
  tabs: readonly ResolvedListView[];
  setCurrent: (changes: Partial<OrderState>) => void;
  dragStart: { current: string[] | undefined };
  enqueue: (ownOrder: readonly string[]) => void;
};

type ActionContext = BaseContext & {
  persistOwnOrder: (nextOwnIds: readonly string[], movedId: string) => void;
};

/** The account-saved view order plus a pending local order and its save queue. */
export function useListViewReorder({
  enabled,
  userId,
  listId,
  cache,
  rows,
  declared,
  chipFields,
  filterBar,
  reconcileViews,
}: Input) {
  const identity = enabled && userId ? `${userId}\u0000${listId}` : "";
  const { current, setCurrent, dragStart } = useOrderState(identity);
  const saveRef = useReorderSaver({ listId });
  const rowsRef = useRef<readonly ListViewRow[]>(rows);
  useEffect(() => {
    rowsRef.current = rows;
  });
  const orderedRows = useMemo(
    () => applyListViewOrder(rows, current.pendingOrder),
    [rows, current.pendingOrder],
  );
  const tabs = useMemo(
    () => resolveListViewTabs(declared, orderedRows, chipFields, filterBar),
    [declared, orderedRows, chipFields, filterBar],
  );
  const { enqueue } = useReorderQueue({
    identity,
    save: saveRef,
    requestIdsFor: (ownOrder) => {
      const latestTabs = resolveListViewTabs(declared, rowsRef.current, chipFields, filterBar);
      return reorderListViewIdsForOwnOrder(latestTabs, ownOrder);
    },
    onSaved: (nextRows) => rememberReorderedListViews(cache, listId, nextRows),
    onReconcile: (isCurrent) =>
      reconcileSavedListViews({ cache, listId, rowsRef, fetchRows: reconcileViews, isCurrent }),
    onLatestSaved: () => setCurrent({ pendingOrder: undefined }),
    onFailed: () =>
      toast.error(t("processes.list.saveViewFailed"), { id: "list-view-save-failed" }),
    onAbandoned: () => forgetSavedListViews(cache, listId),
  });
  const base = { tabs, setCurrent, dragStart, enqueue };
  const persistOwnOrder = (nextOwnIds: readonly string[], movedId: string) =>
    persistListViewOrder(base, nextOwnIds, movedId);
  return {
    tabs,
    reorderStatus: current.status,
    ...reorderActionsFor({ ...base, persistOwnOrder }),
  };
}

function useOrderState(identity: string) {
  const [state, setState] = useState<OrderState>({ identity, status: "" });
  const current = state.identity === identity ? state : { identity, status: "" };
  if (state.identity !== identity) setState(current);
  const dragStart = useRef<string[] | undefined>(undefined);
  useEffect(() => {
    dragStart.current = undefined;
  }, [identity]);
  const setCurrent = (changes: Partial<OrderState>) =>
    setState((previous) => ({
      ...(previous.identity === identity ? previous : { identity, status: "" }),
      ...changes,
    }));
  return { current, setCurrent, dragStart };
}

function reorderActionsFor(context: ActionContext) {
  return {
    moveOwnView: (openSlug: string | null, delta: -1 | 1) =>
      moveListViewOneStep(context, openSlug, delta),
    beginDrag: () => beginListViewDrag(context),
    cancelDrag: () => cancelListViewDrag(context),
    commitDrag: (ownIds: readonly string[], movedId: string) =>
      commitListViewDrag(context, ownIds, movedId),
  };
}

function persistListViewOrder(
  { tabs, setCurrent, enqueue }: BaseContext,
  nextOwnIds: readonly string[],
  movedId: string,
) {
  const status = moveAnnouncementOf(tabs, movedId, nextOwnIds);
  setCurrent({
    pendingOrder: [...nextOwnIds],
    ...(status ? { status } : {}),
  });
  enqueue(nextOwnIds);
}

function moveListViewOneStep(
  { tabs, persistOwnOrder }: ActionContext,
  openSlug: string | null,
  delta: -1 | 1,
) {
  const move = listViewMoveState(tabs, openSlug);
  if ((delta === -1 && !move.canMoveLeft) || (delta === 1 && !move.canMoveRight)) return;
  const movedId = tabs.find(({ slug }) => slug === openSlug)?.row?.id;
  if (!movedId) return;
  const currentIds = ownRowIds(tabs);
  const nextIds = movedListViewOrder(currentIds, movedId, delta);
  if (sameOrder(currentIds, nextIds)) return;
  persistOwnOrder(nextIds, movedId);
}

function beginListViewDrag({ tabs, dragStart }: ActionContext) {
  dragStart.current = ownRowIds(tabs);
}

function cancelListViewDrag({ dragStart }: ActionContext) {
  dragStart.current = undefined;
}

function commitListViewDrag(
  { dragStart, persistOwnOrder }: ActionContext,
  ownIds: readonly string[],
  movedId: string,
) {
  const start = dragStart.current;
  dragStart.current = undefined;
  if (!start || sameOrder(start, ownIds)) return;
  persistOwnOrder(ownIds, movedId);
}

async function reconcileSavedListViews({
  cache,
  listId,
  rowsRef,
  fetchRows,
  isCurrent,
}: {
  cache: ApolloCache;
  listId: string;
  rowsRef: { current: readonly ListViewRow[] };
  fetchRows: () => Promise<readonly ListViewRow[] | null>;
  isCurrent: () => boolean;
}): Promise<boolean> {
  const idsBefore = cachedListViewIdsKey(cache, listId);
  const nextRows = await fetchRows();
  if (!nextRows || !isCurrent()) return false;
  if (cachedListViewIdsKey(cache, listId) !== idsBefore) return false;
  replaceSavedListViews(cache, listId, [...nextRows]);
  rowsRef.current = nextRows;
  return true;
}

function ownRowIds(tabs: readonly ResolvedListView[]): string[] {
  return tabs.filter(({ own }) => own).flatMap(({ row }) => (row ? [row.id] : []));
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function moveAnnouncementOf(
  tabs: readonly ResolvedListView[],
  movedId: string,
  nextOwnIds: readonly string[],
): string | undefined {
  const tab = tabs.find(({ row }) => row?.id === movedId);
  const position = nextOwnIds.indexOf(movedId) + 1;
  if (!tab || position <= 0) return undefined;
  return t("processes.list.viewMoved", {
    name: tab.name,
    position: String(position),
    total: String(nextOwnIds.length),
  });
}
