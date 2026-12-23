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
  /** Whether the browser still keeps the changes: a deleted view's are gone. */
  isKept: () => boolean;
  save: () => void;
};

/** Saves the open view a moment after its last change, and at once when it closes. Sends each change once. */
export function useListViewAutosave({ view, ready, busy, unsaved, isKept, save }: Input) {
  const sent = useRef<UnsavedListView>(undefined);
  const latest = useRef<{ save: () => void; isKept: () => boolean } | null>(null);
  useEffect(() => {
    const saveOnce = () => {
      sent.current = unsaved;
      save();
    };
    const pending = ready && unsaved && unsaved !== sent.current;
    latest.current = pending ? { save: saveOnce, isKept } : null;
  });
  useEffect(() => {
    if (!ready || busy || !unsaved) return;
    const timer = setTimeout(() => latest.current?.save(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, busy, unsaved]);
  useEffect(
    () => () => {
      if (latest.current?.isKept()) latest.current.save();
    },
    [view],
  );
}
