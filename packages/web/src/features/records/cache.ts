import type { ApolloCache } from "@apollo/client";

import { RecordHistoryDocument, type RecordType } from "@/__generated__/graphql";

import { HISTORY_PAGE_SIZE, type HistoryLine } from "./RecordHistory";

/**
 * Puts a line a change just added at the top of a record's cached history, newest first, so a
 * save shows it without a refetch; a history not in the cache stays out of it. Says whether it was
 * in the cache.
 */
export function addHistoryLine(
  cache: ApolloCache,
  { recordType, recordId, line }: { recordType: RecordType; recordId: string; line: HistoryLine },
): boolean {
  const cached = cache.updateQuery(
    {
      query: RecordHistoryDocument,
      variables: { recordType, recordId, first: HISTORY_PAGE_SIZE },
    },
    (data) =>
      data && !data.recordHistory.edges.some(({ node }) => node.id === line.id)
        ? {
            recordHistory: {
              ...data.recordHistory,
              edges: [{ __typename: "RecordChangeEdge", node: line }, ...data.recordHistory.edges],
            },
          }
        : data,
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
  added: { recordType: RecordType; recordId: string; line: HistoryLine },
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
