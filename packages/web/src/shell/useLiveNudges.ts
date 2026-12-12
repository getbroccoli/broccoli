// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A nudge refetches open queries, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { type ChangedRecord, forgetSession, markRecordsStale, TAB_ID } from "@/apollo";

/** The open queries that show the person's agent connection and what their agent does. */
const AGENT_CONNECTION_QUERIES = new Set([
  "YourAgent",
  "YourAgentActivity",
  "LeftNavAgentConnection",
  "AgentCallBubbles",
  "AgentTokens",
  "Studio",
]);

/** How long to wait before reopening a stream the browser gave up on. */
const REOPEN_MS = 10_000;

/** A message of the live stream: what to read again, never data. */
type LiveMessage =
  | { type: "records.changed"; records: ChangedRecord[] }
  | { type: "session.changed" }
  | { type: "agentConnection.changed" | "agentActivity.recorded" };

/**
 * Keeps what the page shows current while the person is signed in, as the server tells this tab:
 * - records someone else changed, which the queries that show them read again;
 * - a change of what the person may do, after which the session reads again and nothing cached stays;
 * - their agent connecting, a connection ending or their agent calling a tool, after which the
 *   open queries that show it read again.
 *
 * A dropped stream reopens, and the whole cache reads again then, for a change made while it was closed.
 */
export function useLiveNudges(): void {
  const apolloClient = useApolloClient();
  const router = useRouter();
  useEffect(() => {
    // One read at a time, so an older answer never lands after a newer one; nudges that arrive
    // meanwhile make one more read once it ends.
    let reading: Promise<unknown> | null = null;
    let readAgain = false;
    const readAgentQueries = () =>
      apolloClient.refetchQueries({
        include: "active",
        onQueryUpdated: (query) =>
          AGENT_CONNECTION_QUERIES.has(query.queryName ?? "") &&
          // A new read: one already in flight may have read the state before the change.
          apolloClient.query({
            query: query.query,
            variables: query.variables,
            fetchPolicy: "network-only",
            context: { queryDeduplication: false },
          }),
      });
    const readAgentAgain = () => {
      if (reading) {
        readAgain = true;
        return;
      }
      reading = Promise.resolve(readAgentQueries()).finally(() => {
        reading = null;
        if (readAgain) {
          readAgain = false;
          readAgentAgain();
        }
      });
    };
    const onMessage = async (message: LiveMessage) => {
      if (message.type === "records.changed") await markRecordsStale(apolloClient, message.records);
      else if (message.type === "session.changed") {
        forgetSession();
        await router.invalidate();
        // Hidden queries may hold what the person may no longer read.
        await apolloClient.resetStore();
      } else readAgentAgain();
    };
    // Hidden queries missed what changed while the stream was closed, so nothing cached stays.
    return openLiveStream(onMessage, () => void apolloClient.resetStore().catch(() => undefined));
  }, [apolloClient, router]);
}

/**
 * Opens this tab's live stream and reopens it when dropped, even after an error reply, which makes
 * the browser give up, such as a proxy's during a deploy. Returns what closes it.
 */
function openLiveStream(
  onMessage: (message: LiveMessage) => Promise<void>,
  onReopened: () => void,
): () => void {
  let dropped = false;
  let stream: EventSource;
  let reopen: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    stream = new EventSource(`/api/live?tab=${TAB_ID}`);
    stream.onmessage = (event: MessageEvent<string>) =>
      void onMessage(JSON.parse(event.data) as LiveMessage);
    stream.onopen = () => {
      if (dropped) onReopened();
      dropped = false;
    };
    stream.onerror = () => {
      dropped = true;
      if (stream.readyState === EventSource.CLOSED) reopen = setTimeout(open, REOPEN_MS);
    };
  };
  open();
  return () => {
    clearTimeout(reopen);
    stream.close();
  };
}
