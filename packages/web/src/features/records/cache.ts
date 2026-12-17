import type { ApolloCache } from "@apollo/client";

import { RecordHistoryDocument } from "@/__generated__/graphql";
import { onRecordChanged } from "@/apollo";

import { HISTORY_PAGE_SIZE, type HistoryLine } from "./RecordHistory";

/** Drops cached record types whose field descriptions the server computes. */
export function forgetRecordTypes(cache: ApolloCache): void {
  cache.evict({ fieldName: "recordTypes" });
}

onRecordChanged((cache, { type }) => {
  if (type === "company") forgetRecordTypes(cache);
});

/**
 * Puts a line a change just added into a record's cached history, newest first in the server's
 * order whatever order answers arrive in, so a save shows it without a refetch; a history not in
 * the cache stays out of it. Says whether it was in the cache.
 */
export function addHistoryLine(
  cache: ApolloCache,
  { recordType, recordId, line }: { recordType: string; recordId: string; line: HistoryLine },
): boolean {
  const cached = cache.updateQuery(
    {
      query: RecordHistoryDocument,
      variables: { recordType, recordId, first: HISTORY_PAGE_SIZE },
    },
    (data) => {
      if (!data || data.recordHistory.edges.some(({ node }) => node.id === line.id)) return data;
      const { edges } = data.recordHistory;
      // The server lists lines by id, newest first; its ids are increasing integers.
      const after = edges.findIndex(({ node }) => BigInt(node.id) < BigInt(line.id));
      const at = after === -1 ? edges.length : after;
      const edge = { __typename: "RecordChangeEdge" as const, node: line };
      return {
        recordHistory: {
          ...data.recordHistory,
          edges: [...edges.slice(0, at), edge, ...edges.slice(at)],
        },
      };
    },
  );
  return cached !== null;
}

/**
 * Adds the line now or, while the record's first history page is still loading and may answer from
 * before the change, once it arrives. Lines waiting for the same history are added in the order
 * given, as its watches run in the order they started. Returns a stop for the wait.
 */
export function addHistoryLineOnLoad(
  cache: ApolloCache,
  added: { recordType: string; recordId: string; line: HistoryLine },
): () => void {
  if (addHistoryLine(cache, added)) return () => undefined;
  const stop = cache.watch({
    query: RecordHistoryDocument,
    variables: { recordType: added.recordType, recordId: added.recordId, first: HISTORY_PAGE_SIZE },
    optimistic: false,
    callback: ({ complete }) => {
      if (!complete) return;
      stop();
      addHistoryLine(cache, added);
    },
  });
  return stop;
}
