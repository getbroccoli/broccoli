import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef } from "react";

import { ReorderListViewsDocument, type ReorderListViewsInput } from "@/__generated__/graphql";

export type ReorderRow = { id: string; position: number };

type SaveResult =
  { kind: "saved"; rows: readonly ReorderRow[] } | { kind: "invalid-ids" } | { kind: "failed" };
type QueuedReorder = { ownOrder: string[]; version: number };
type SaveRef = { current: (ids: string[]) => Promise<SaveResult> };

type QueueOptions = {
  identity: string;
  save: SaveRef;
  requestIdsFor: (ownOrder: readonly string[]) => string[];
  onSaved: (rows: readonly ReorderRow[]) => boolean;
  onReconcile: (isCurrent: () => boolean) => Promise<boolean>;
  onLatestSaved: () => void;
  onFailed: () => void;
  onAbandoned: () => void;
};

type DrainInput = Omit<QueueOptions, "identity" | "onLatestSaved"> & {
  queued: { current: QueuedReorder | null };
  running: { current: boolean };
  isCurrent: () => boolean;
  onLatestSaved: (job: QueuedReorder) => void;
};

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
export function useReorderQueue(options: QueueOptions) {
  const {
    identity,
    save,
    requestIdsFor,
    onSaved,
    onReconcile,
    onLatestSaved,
    onFailed,
    onAbandoned,
  } = options;
  const queued = useRef<QueuedReorder | null>(null);
  const running = useRef(false);
  const version = useRef(0);
  const session = useRef(0);
  const onAbandonedRef = useRef(onAbandoned);
  useEffect(() => {
    onAbandonedRef.current = onAbandoned;
  });
  useEffect(
    () => () => {
      const wasRunning = running.current;
      session.current += 1;
      queued.current = null;
      running.current = false;
      version.current = 0;
      if (wasRunning) onAbandonedRef.current();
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
      onReconcile,
      onLatestSaved: (job) => {
        if (job.version === version.current) onLatestSaved();
      },
      onFailed,
      onAbandoned: () => onAbandonedRef.current(),
    });
  };
  return { enqueue };
}

async function drainReorderQueue(input: DrainInput) {
  const { queued, running, isCurrent, onAbandoned } = input;
  try {
    while (queued.current && isCurrent()) {
      const job = queued.current;
      queued.current = null;
      if ((await queueResultFor(job, input)) === "stale") {
        onAbandoned();
        return;
      }
    }
  } finally {
    if (isCurrent()) running.current = false;
  }
}

async function queueResultFor(
  job: QueuedReorder,
  input: DrainInput,
  retried = false,
): Promise<"stale" | "handled"> {
  const { save, requestIdsFor, isCurrent, onSaved, onReconcile, onLatestSaved, onFailed } = input;
  const result = await save.current(requestIdsFor(job.ownOrder));
  if (!isCurrent()) return "stale";
  if (result.kind === "saved") {
    let done = onSaved(result.rows);
    if (!done) {
      done = await onReconcile(isCurrent).catch(() => false);
      if (!isCurrent()) return "stale";
    }
    if (done) onLatestSaved(job);
    return "handled";
  }
  if (result.kind === "invalid-ids") {
    await onReconcile(isCurrent).catch(() => false);
    if (!isCurrent()) return "stale";
    // Another change may have added a view meanwhile, such as a built-in's first save.
    if (!retried) return queueResultFor(job, input, true);
  }
  onFailed();
  return "handled";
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
