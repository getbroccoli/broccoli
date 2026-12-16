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

type PendingSave = {
  timer: ReturnType<typeof setTimeout>;
  snapshot: Snapshot;
  chips: FilterChip[];
};

type SaveRun = (snapshot: Snapshot, chips: FilterChip[]) => Promise<void>;
type SaveViewRun = ReturnType<
  typeof usePayloadMutation<SaveListViewMutation, SaveListViewMutationVariables>
>[0];

/**
 * Saves the open view's chips 500 ms after the last change, one save after another. Flushes the
 * queued edit on view change and lets explicit edits settle before their own write.
 */
export function useListViewChipAutosave(
  enabled: boolean,
  listId: string,
  openTab: ResolvedListView | undefined,
  cache: ApolloCache,
  refetchViews: () => void,
) {
  const [saveView] = usePayloadMutation(SaveListViewDocument);
  const pending = useRef<PendingSave | null>(null);
  const inFlight = useRef<Promise<void>>(Promise.resolve());
  const saveRef = useRef<SaveRun>(() => Promise.resolve());
  useEffect(() => {
    saveRef.current = (snapshot, chips) =>
      saveViewChips({ saveView, listId, cache, snapshot, chips, refetchViews });
  });
  const queue = (snapshot: Snapshot, chips: FilterChip[]) => {
    inFlight.current = inFlight.current
      .then(() => saveRef.current(snapshot, chips))
      .catch(() => undefined);
  };
  const flush = useCallback(() => {
    const current = pending.current;
    if (!current) return;
    clearTimeout(current.timer);
    pending.current = null;
    queue(current.snapshot, current.chips);
  }, []);
  const cancelAndSettle = useCallback(async (flushPending = false) => {
    if (pending.current) {
      clearTimeout(pending.current.timer);
      if (flushPending) queue(pending.current.snapshot, pending.current.chips);
      pending.current = null;
    }
    await inFlight.current;
  }, []);
  const schedule = (chips: FilterChip[]) => {
    if (!enabled || !openTab) return;
    if (pending.current) clearTimeout(pending.current.timer);
    const snapshot = { target: openTab.target, name: openTab.name };
    const timer = setTimeout(() => {
      pending.current = null;
      queue(snapshot, chips);
    }, CHIP_SAVE_DELAY_MS);
    pending.current = { timer, snapshot, chips };
  };
  return { schedule, flush, cancelAndSettle };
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
