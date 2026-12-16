import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { FilterField } from "@getbroccoli/web-sdk/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ReorderListViewsDocument, type ReorderListViewsInput } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { rememberReorderedListViews } from "../cache";
import {
  applyListViewOrder,
  type DeclaredListView,
  listViewMoveState,
  type ListViewRow,
  movedListViewOrder,
  reorderListViewIds,
  resolveListViewTabs,
  type ResolvedListView,
} from "./personalListViews";

type Input = {
  enabled: boolean;
  userId: string | undefined;
  listId: string;
  cache: ApolloCache;
  rows: readonly ListViewRow[];
  declared: readonly DeclaredListView[];
  chipFields: readonly FilterField[];
  filterBar: boolean;
  refetchViews: () => void;
};

type OrderState = {
  identity: string;
  pendingOrder?: string[];
  dragOrder?: string[];
  status: string;
};

type QueuedReorder = { ids: string[]; version: number };

type BaseContext = {
  tabs: readonly ResolvedListView[];
  setCurrent: (changes: Partial<OrderState>) => void;
  dragStart: { current: string[] | undefined };
  enqueue: (ids: string[]) => void;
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
  refetchViews,
}: Input) {
  const identity = enabled && userId ? `${userId}\u0000${listId}` : "";
  const { current, setCurrent, dragStart } = useOrderState(identity);
  const saveRef = useReorderSaver({ listId, cache, refetchViews });
  const { enqueue } = useReorderQueue({
    identity,
    save: saveRef,
    onLatestSaved: () => setCurrent({ pendingOrder: undefined }),
    onFailure: () =>
      toast.error(t("processes.list.saveViewFailed"), { id: "list-view-save-failed" }),
  });
  const order = current.dragOrder ?? current.pendingOrder;
  const orderedRows = useMemo(() => applyListViewOrder(rows, order), [rows, order]);
  const tabs = useMemo(
    () => resolveListViewTabs(declared, orderedRows, chipFields, filterBar),
    [declared, orderedRows, chipFields, filterBar],
  );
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

function useReorderSaver({
  listId,
  cache,
  refetchViews,
}: {
  listId: string;
  cache: ApolloCache;
  refetchViews: () => void;
}) {
  const [reorderViews] = usePayloadMutation(ReorderListViewsDocument);
  const saveRef = useRef<(ids: string[]) => Promise<boolean>>(() => Promise.resolve(false));
  useEffect(() => {
    saveRef.current = async (ids) => {
      try {
        const result = await reorderViews({
          variables: { input: { listId, ids } satisfies ReorderListViewsInput },
        });
        if (!result.listViews) return false;
        if (!rememberReorderedListViews(cache, listId, result.listViews)) refetchViews();
        return true;
      } catch {
        return false;
      }
    };
  });
  return saveRef;
}

function useReorderQueue({
  identity,
  save,
  onLatestSaved,
  onFailure,
}: {
  identity: string;
  save: { current: (ids: string[]) => Promise<boolean> };
  onLatestSaved: () => void;
  onFailure: () => void;
}) {
  const queued = useRef<QueuedReorder | null>(null);
  const running = useRef(false);
  const version = useRef(0);
  const session = useRef(0);
  useEffect(
    () => () => {
      session.current += 1;
      queued.current = null;
      running.current = false;
      version.current = 0;
    },
    [identity],
  );
  const enqueue = (ids: string[]) => {
    version.current += 1;
    queued.current = { ids, version: version.current };
    if (running.current) return;
    running.current = true;
    const currentSession = session.current;
    void drainReorderQueue({
      queued,
      running,
      save,
      isCurrent: () => session.current === currentSession,
      onSaved: (job) => {
        if (job.version === version.current) onLatestSaved();
      },
      onFailed: onFailure,
    });
  };
  return { enqueue };
}

function reorderActionsFor(context: ActionContext) {
  return {
    moveOwnView: (openSlug: string | null, delta: -1 | 1) =>
      moveListViewOneStep(context, openSlug, delta),
    beginDrag: () => beginListViewDrag(context),
    previewDragOwnOrder: (ownIds: readonly string[]) =>
      context.setCurrent({ dragOrder: [...ownIds] }),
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
    dragOrder: undefined,
    ...(status ? { status } : {}),
  });
  enqueue(reorderIdsForOwnOrder(tabs, nextOwnIds));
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

function beginListViewDrag({ tabs, setCurrent, dragStart }: ActionContext) {
  const currentIds = ownRowIds(tabs);
  dragStart.current = currentIds;
  setCurrent({ dragOrder: currentIds });
}

function cancelListViewDrag({ setCurrent, dragStart }: ActionContext) {
  dragStart.current = undefined;
  setCurrent({ dragOrder: undefined });
}

function commitListViewDrag(
  { setCurrent, dragStart, persistOwnOrder }: ActionContext,
  ownIds: readonly string[],
  movedId: string,
) {
  const start = dragStart.current;
  dragStart.current = undefined;
  if (!start || sameOrder(start, ownIds)) {
    setCurrent({ dragOrder: undefined });
    return;
  }
  persistOwnOrder(ownIds, movedId);
}

async function drainReorderQueue({
  queued,
  running,
  save,
  isCurrent,
  onSaved,
  onFailed,
}: {
  queued: { current: QueuedReorder | null };
  running: { current: boolean };
  save: { current: (ids: string[]) => Promise<boolean> };
  isCurrent: () => boolean;
  onSaved: (job: QueuedReorder) => void;
  onFailed: () => void;
}) {
  try {
    while (queued.current && isCurrent()) {
      const job = queued.current;
      queued.current = null;
      const saved = await save.current(job.ids);
      if (!isCurrent()) return;
      if (saved) onSaved(job);
      else onFailed();
    }
  } finally {
    if (isCurrent()) running.current = false;
  }
}

function ownRowIds(tabs: readonly ResolvedListView[]): string[] {
  return tabs.filter(({ own }) => own).flatMap(({ row }) => (row ? [row.id] : []));
}

function reorderIdsForOwnOrder(
  tabs: readonly ResolvedListView[],
  ownIds: readonly string[],
): string[] {
  const ids = reorderListViewIds(tabs);
  const ownCount = tabs.filter(({ own }) => own).length;
  return [...ids.slice(0, ids.length - ownCount), ...ownIds];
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
