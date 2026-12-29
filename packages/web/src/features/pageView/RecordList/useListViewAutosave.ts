import { useEffect, useRef } from "react";

import type { UnsavedListView } from "./listViewLayout";

const SAVE_DELAY_MS = 1000;

type Input = {
  /** The open view; opening another saves this one's changes at once. */
  view: string;
  ready: boolean;
  /** Whether another change of the views is being sent; the save waits for it. */
  busy: boolean;
  unsaved: UnsavedListView | undefined;
  save: () => void;
};

/** Saves the open view a moment after its last change, and at once when it closes. Sends each change once. */
export function useListViewAutosave({ view, ready, busy, unsaved, save }: Input) {
  const sent = useRef<UnsavedListView>(undefined);
  const latest = useRef<(() => void) | null>(null);
  useEffect(() => {
    const saveOnce = () => {
      sent.current = unsaved;
      save();
    };
    const pending = ready && unsaved && unsaved !== sent.current;
    latest.current = pending ? saveOnce : null;
  });
  useEffect(() => {
    if (!ready || busy || !unsaved) return;
    const timer = setTimeout(() => latest.current?.(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, busy, unsaved]);
  useEffect(() => () => latest.current?.(), [view]);
}
