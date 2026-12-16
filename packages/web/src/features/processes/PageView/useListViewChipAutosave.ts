import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

import {
  SaveListViewDocument,
  type ListViewSaveInput,
  type SaveListViewMutation,
  type SaveListViewMutationVariables,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView } from "../cache";
import { listViewTargetInput } from "./listViewBrowser";
import type { ListViewTarget, ResolvedListView } from "./personalListViews";

/** How long chip edits wait before saving to the account. */
const CHIP_SAVE_DELAY_MS = 500;

type Snapshot = { target: ListViewTarget; name: string };
type QueuedSave = { snapshot: Snapshot; chips: FilterChip[] };
type PendingSave = QueuedSave & { timer: ReturnType<typeof setTimeout> };
type SaveRun = (snapshot: Snapshot, chips: FilterChip[]) => Promise<void>;
type SaveViewRun = ReturnType<
  typeof usePayloadMutation<SaveListViewMutation, SaveListViewMutationVariables>
>[0];

/**
 * Saves the open view's chips 500 ms after the last change, keeping one in-flight write and the
 * latest queued edit. Pauses a view while an explicit action writes it.
 */
export function useListViewChipAutosave(
  enabled: boolean,
  listId: string,
  openTab: ResolvedListView | undefined,
  cache: ApolloCache,
  refetchViews: () => void,
) {
  // The saved-view cache helpers merge this response, so Apollo must not normalize it.
  const [saveView] = usePayloadMutation(SaveListViewDocument, { fetchPolicy: "no-cache" });
  const pending = useRef<PendingSave | null>(null);
  const queued = useRef<QueuedSave | null>(null);
  const running = useRef(false);
  const draining = useRef<Promise<void>>(Promise.resolve());
  const paused = useRef(new Set<string>());
  const saveRef = useRef<SaveRun>(() => Promise.resolve());
  useEffect(() => {
    saveRef.current = (snapshot, chips) =>
      saveViewChips({ saveView, listId, cache, snapshot, chips, refetchViews });
  });
  const enqueue = (snapshot: Snapshot, chips: FilterChip[]) => {
    queued.current = { snapshot, chips };
    if (running.current) return;
    running.current = true;
    draining.current = drainQueue(queued, running, saveRef);
  };
  const flush = useCallback(() => {
    flushPendingSave(pending, enqueue);
  }, []);
  const cancelAndSettle = useCallback(async (flushPending = false) => {
    await cancelSaves({ pending, queued, draining, enqueue }, flushPending);
  }, []);
  const pause = (target: ListViewTarget) => pauseView(paused, target);
  const schedule = (chips: FilterChip[]) => {
    if (!enabled || !openTab || paused.current.has(targetKey(openTab.target))) return;
    if (pending.current) clearTimeout(pending.current.timer);
    const snapshot = { target: openTab.target, name: openTab.name };
    const timer = setTimeout(() => {
      pending.current = null;
      enqueue(snapshot, chips);
    }, CHIP_SAVE_DELAY_MS);
    pending.current = { timer, snapshot, chips };
  };
  return { schedule, flush, cancelAndSettle, pause };
}

function flushPendingSave(
  pending: { current: PendingSave | null },
  enqueue: (snapshot: Snapshot, chips: FilterChip[]) => void,
): void {
  const current = pending.current;
  if (!current) return;
  clearTimeout(current.timer);
  pending.current = null;
  enqueue(current.snapshot, current.chips);
}

async function cancelSaves(
  refs: {
    pending: { current: PendingSave | null };
    queued: { current: QueuedSave | null };
    draining: { current: Promise<void> };
    enqueue: (snapshot: Snapshot, chips: FilterChip[]) => void;
  },
  flushPending: boolean,
): Promise<void> {
  if (refs.pending.current) {
    clearTimeout(refs.pending.current.timer);
    if (flushPending) {
      refs.enqueue(refs.pending.current.snapshot, refs.pending.current.chips);
    }
    refs.pending.current = null;
  }
  if (!flushPending) refs.queued.current = null;
  await refs.draining.current;
}

function pauseView(paused: { current: Set<string> }, target: ListViewTarget): () => void {
  const key = targetKey(target);
  paused.current.add(key);
  return () => paused.current.delete(key);
}

async function drainQueue(
  queued: { current: QueuedSave | null },
  running: { current: boolean },
  saveRef: { current: SaveRun },
): Promise<void> {
  try {
    while (queued.current) {
      const item = queued.current;
      queued.current = null;
      await saveRef.current(item.snapshot, item.chips);
    }
  } finally {
    running.current = false;
  }
}

function targetKey(target: ListViewTarget): string {
  return "id" in target ? `id:${target.id}` : `builtIn:${target.builtIn}`;
}

async function saveViewChips({
  saveView,
  listId,
  cache,
  snapshot,
  chips,
  refetchViews,
}: {
  saveView: SaveViewRun;
  listId: string;
  cache: ApolloCache;
  snapshot: Snapshot;
  chips: FilterChip[];
  refetchViews: () => void;
}): Promise<void> {
  try {
    const result = await saveView({
      variables: {
        input: {
          listId,
          ...listViewTargetInput(snapshot.target),
          name: snapshot.name,
          chips,
        } satisfies ListViewSaveInput,
      },
    });
    if (result.listView && !putSavedListView(cache, listId, result.listView)) refetchViews();
  } catch {
    toast.error(t("processes.list.saveViewFailed"), { id: "list-view-save-failed" });
  }
}
