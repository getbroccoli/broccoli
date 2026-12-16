import { type ApolloCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import type { FilterChip } from "@getbroccoli/web-sdk/ui";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

import { SaveListViewDocument, type ListViewSaveInput } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { putSavedListView } from "../cache";
import { listViewTargetInput } from "./listViewBrowser";
import type { ListViewTarget, ResolvedListView } from "./personalListViews";

/** How long chip edits wait before saving to the account. */
const CHIP_SAVE_DELAY_MS = 500;

type PendingSave = {
  timer: ReturnType<typeof setTimeout>;
  snapshot: { target: ListViewTarget; name: string };
  chips: FilterChip[];
};

/** Saves the open view's chips 500 ms after the last change and flushes on view change. */
export function useListViewChipAutosave(
  enabled: boolean,
  listId: string,
  openTab: ResolvedListView | undefined,
  cache: ApolloCache,
) {
  const [saveView] = usePayloadMutation(SaveListViewDocument);
  const pending = useRef<PendingSave | null>(null);
  const saveRef = useRef<(snapshot: PendingSave["snapshot"], chips: FilterChip[]) => Promise<void>>(
    () => Promise.resolve(),
  );
  useEffect(() => {
    saveRef.current = async (snapshot, chips) => {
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
        if (result.listView) putSavedListView(cache, listId, result.listView);
      } catch {
        toast.error(t("processes.list.saveViewFailed"), { id: "list-view-save-failed" });
      }
    };
  });
  const flush = useCallback(() => {
    const current = pending.current;
    if (!current) return;
    clearTimeout(current.timer);
    pending.current = null;
    void saveRef.current(current.snapshot, current.chips);
  }, []);
  const schedule = (chips: FilterChip[]) => {
    if (!enabled || !openTab) return;
    if (pending.current) clearTimeout(pending.current.timer);
    const snapshot = { target: openTab.target, name: openTab.name };
    const timer = setTimeout(() => {
      pending.current = null;
      void saveRef.current(snapshot, chips);
    }, CHIP_SAVE_DELAY_MS);
    pending.current = { timer, snapshot, chips };
  };
  return { schedule, flush };
}
