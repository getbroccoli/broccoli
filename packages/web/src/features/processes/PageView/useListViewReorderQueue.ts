import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef } from "react";

import { ReorderListViewsDocument, type ReorderListViewsInput } from "@/__generated__/graphql";

export type ReorderRow = { id: string; position: number };

type SaveResult =
  { kind: "saved"; rows: readonly ReorderRow[] } | { kind: "invalid-ids" } | { kind: "failed" };
type QueuedReorder = { ownOrder: string[]; version: number };
type SaveRef = { current: (ids: string[]) => Promise<SaveResult> };

/** Sends one reorder request without Apollo writing normalized positions into the cache. */
export function useReorderSaver({ listId }: { listId: string }) {
  const [reorderViews] = usePayloadMutation(ReorderListViewsDocument, {
    // Stale responses must not normalize positions before the queue merges them.
    fetchPolicy: "no-cache",
  });
  const saveRef = useRef<(ids: string[]) => Promise<SaveResult>>(() =>
    Promise.resolve({ kind: "failed" }),
  );
  useEffect(() => {
    saveRef.current = async (ids): Promise<SaveResult> => {
      try {
        const result = await reorderViews({
          variables: { input: { listId, ids } satisfies ReorderListViewsInput },
        });
        if (!result.listViews) return { kind: "failed" };
        return { kind: "saved", rows: result.listViews };
      } catch (error) {
        return { kind: isInvalidIdsRefusal(error) ? "invalid-ids" : "failed" };
      }
    };
  });
  return saveRef;
}

/** One in-flight reorder, one replaceable queued latest own order, and a guarded session. */
export function useReorderQueue({
  identity,
  save,
  requestIdsFor,
  onSaved,
  onLatestSaved,
  onInvalidRefusal,
  onFailed,
}: {
  identity: string;
  save: SaveRef;
  requestIdsFor: (ownOrder: readonly string[]) => string[];
  onSaved: (rows: readonly ReorderRow[]) => Promise<boolean>;
  onLatestSaved: () => void;
  onInvalidRefusal: () => void;
  onFailed: () => void;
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
  const enqueue = (ownOrder: readonly string[]) => {
    version.current += 1;
    queued.current = { ownOrder: [...ownOrder], version: version.current };
    if (running.current) return;
    running.current = true;
    const currentSession = session.current;
    void drainReorderQueue({
      queued,
      running,
      save,
      requestIdsFor,
      isCurrent: () => session.current === currentSession,
      onSaved,
      onLatestSaved: (job) => {
        if (job.version === version.current) onLatestSaved();
      },
      onInvalidRefusal,
      onFailed,
    });
  };
  return { enqueue };
}

async function drainReorderQueue({
  queued,
  running,
  save,
  requestIdsFor,
  isCurrent,
  onSaved,
  onLatestSaved,
  onInvalidRefusal,
  onFailed,
}: {
  queued: { current: QueuedReorder | null };
  running: { current: boolean };
  save: SaveRef;
  requestIdsFor: (ownOrder: readonly string[]) => string[];
  isCurrent: () => boolean;
  onSaved: (rows: readonly ReorderRow[]) => Promise<boolean>;
  onLatestSaved: (job: QueuedReorder) => void;
  onInvalidRefusal: () => void;
  onFailed: () => void;
}) {
  try {
    while (queued.current && isCurrent()) {
      const job = queued.current;
      queued.current = null;
      const result = await save.current(requestIdsFor(job.ownOrder));
      if (!isCurrent()) return;
      if (result.kind === "saved") {
        const reconciled = await onSaved(result.rows);
        if (!isCurrent()) return;
        if (reconciled) onLatestSaved(job);
      } else {
        if (result.kind === "invalid-ids") onInvalidRefusal();
        onFailed();
      }
    }
  } finally {
    if (isCurrent()) running.current = false;
  }
}

function isInvalidIdsRefusal(error: unknown): boolean {
  if (!(error instanceof PayloadFailure)) return false;
  const payloadError = error.payloadError as {
    __typename?: string;
    fields?: readonly { field?: string; code?: string }[];
  };
  return (
    payloadError.__typename === "InvalidInputError" &&
    (payloadError.fields ?? []).some(({ field, code }) => field === "ids" && code === "invalid")
  );
}
