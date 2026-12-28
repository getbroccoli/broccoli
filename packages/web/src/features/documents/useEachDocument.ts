import { useState } from "react";
import type { RefetchQuery } from "@getbroccoli/web-sdk/data";

import { useRefetchQueries } from "@/apollo";

import type { DocumentRow } from "./cache";

type Options = {
  documents: readonly DocumentRow[];
  /** Changes one document; rejects when it was refused. */
  change: (document: DocumentRow) => Promise<unknown>;
  /** Runs for each document changed, while the others may still wait. */
  onChanged?: (id: string) => void;
  /** Read again once at the end, not after each document. */
  refetch: RefetchQuery[];
};

/**
 * Changes documents one after another, as the API takes one at a time. Those refused stay in
 * `left` with the last `error`, and another `run` tries only them.
 */
export function useEachDocument({ documents, change, onChanged, refetch }: Options) {
  const refetchQueries = useRefetchQueries();
  const [{ left, error }, setOutcome] = useState<{
    left: readonly DocumentRow[];
    error: unknown;
  }>({
    left: documents,
    error: null,
  });
  const [running, setRunning] = useState(false);

  /** Resolves with whether every document is changed. */
  const run = async (): Promise<boolean> => {
    setRunning(true);
    const refused: DocumentRow[] = [];
    let lastError: unknown = null;
    for (const document of left) {
      try {
        await change(document);
        onChanged?.(document.id);
      } catch (error) {
        refused.push(document);
        lastError = error;
      }
    }
    // The changes are saved whether or not the lists read again.
    await refetchQueries({ include: refetch }).catch(() => undefined);
    setOutcome({ left: refused, error: lastError });
    setRunning(false);
    return refused.length === 0;
  };

  return { run, running, left, error };
}
