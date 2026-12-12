// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A nudge re-reads open queries, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { type ChangedRecord, forgetSession, markRecordsStale, TAB_ID } from "@/apollo";

/** The person's own agent rows, which only the fields that hold them show. */
const AGENT_RECORD_TYPES = new Set([
  "agent_activity",
  "agent_connection",
  "ended_agent_connection",
  "agent_token",
]);

/** How long to wait before reopening a stream the browser gave up on. */
const REOPEN_MS = 10_000;

/** A message of the live stream: what to read again, never data. */
type LiveMessage =
  { type: "records.changed"; records: ChangedRecord[] } | { type: "session.changed" };

/**
 * Keeps what the page shows current while the person is signed in, as the server tells this tab:
 * - records someone else changed, which the queries that show them read again;
 * - a change of what the person may do, after which the session reads again and nothing cached stays.
 * A person's own agent connection and calls arrive as record changes too, so they read again the
 * same way, and a hidden query reads from the server when shown next.
 *
 * A dropped stream reopens, and the whole cache reads again then, for a change made while it was closed.
 */
export function useLiveNudges(): void {
  const apolloClient = useApolloClient();
  const router = useRouter();
  useEffect(() => {
    const onMessage = async (message: LiveMessage) => {
      if (message.type === "records.changed") {
        // An agent's rows show only where the fields that hold them do, so the rest stays as it is.
        const everyOpenQuery = !message.records.every(({ type }) => AGENT_RECORD_TYPES.has(type));
        await markRecordsStale(apolloClient, message.records, { everyOpenQuery });
      } else {
        forgetSession();
        await router.invalidate();
        // Hidden queries may hold what the person may no longer read.
        await apolloClient.resetStore();
      }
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
