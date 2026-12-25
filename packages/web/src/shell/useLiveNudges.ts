import { type ApolloClient } from "@apollo/client";
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A nudge re-reads open queries, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import {
  type ChangedRecord,
  clearCacheForAccess,
  clearRecordListTotals,
  forgetSession,
  hasBroadRecordChange,
  markRecordsStale,
  readAfterReconnect,
  settleRecordListTotals,
  TAB_ID,
} from "@/apollo";
import { AppPageDocument, TaskPanelDocument, type TaskPanelQuery } from "@/__generated__/graphql";
import { onNewDay } from "@/lib/onNewDay";

import { queueLiveRead } from "./queueLiveRead";
import { queueRecordChanges } from "./queueRecordChanges";

/** The route of a module's app page, the catch-all for any address no other route takes. */
const APP_PAGE_ROUTE_ID = "/_authenticated/$";

/** The route of a task's panel, which opens over the task list. */
const TASK_PANEL_ROUTE_ID = "/_authenticated/tasks/$taskId";

/** The open task panel's query, which the shell refreshes through one queue. */
const TASK_PANEL_QUERY_NAME = "TaskPanel";

/** How long messages gather before the page and the panel read once more, as they often come in bursts. */
const LIVE_READ_DELAY_MS = 100;

/** How long to wait before reopening a stream the browser gave up on. */
const REOPEN_MS = 10_000;

/** The part of a route match that says which route it is and what its address names. */
type TaskPanelMatch = { routeId: string; params: object };

/** A message of the live stream: what to read again, never data. */
type LiveMessage =
  { type: "records.changed"; records: ChangedRecord[] } | { type: "session.changed" };

/**
 * Keeps what the page shows current while the person is signed in, as the server tells this tab:
 * - records someone else changed, which the queries that show them read again, and the open app page
 *   and approval panel with them;
 * - a change of what the person may do, after which the session reads again and nothing cached stays.
 * A person's own agent connection and calls arrive as record changes too, so they read again the
 * same way, and a hidden query reads from the server when shown next.
 *
 * A dropped stream reopens, and every query on screen reads again then, keeping what it shows until
 * the new answer, for a change made while it was closed; an answer no query on screen reads that
 * root field of reads from the API when it shows next. A new day reads everything again the same
 * way, as a page's lists keep the date it was opened on.
 */
export function useLiveNudges(signedIn: boolean): void {
  const apolloClient = useApolloClient();
  const router = useRouter();
  useEffect(() => {
    if (!signedIn) return;
    const readAppPage = queueLiveRead(
      () => refreshOpenPage(router, apolloClient),
      LIVE_READ_DELAY_MS,
    );
    let reconnecting = false;
    const readPanel = queueLiveRead(async () => {
      if (reconnecting) {
        reconnecting = false;
        // The read of every open query includes the task panel, so wait for the preceding panel read.
        await readAfterReconnect(apolloClient).finally(() => readAppPage.request());
        return;
      }
      const taskId = openTaskId(router.state.matches);
      if (taskId) await readTaskPanel(apolloClient, taskId);
    }, LIVE_READ_DELAY_MS);
    /** Reads the open app page and approval panel again, and everything else that shows the records. */
    const readChangedRecords = async (records: readonly ChangedRecord[]): Promise<void> => {
      const everyOpenQuery = hasBroadRecordChange(records);
      if (namesOpenApproval(apolloClient, router.state.matches, records)) readPanel.request();
      if (everyOpenQuery) readAppPage.request();
      await markRecordsStale(apolloClient, records, {
        everyOpenQuery,
        readElsewhere: (queryName) => {
          // AgentActivity queues a read after its in-flight request, including the first load.
          if (
            queryName === "YourAgentActivity" &&
            records.some(({ type }) => type === "agent_activity")
          )
            return true;
          if (queryName !== TASK_PANEL_QUERY_NAME) return false;
          readPanel.request();
          return true;
        },
      });
    };
    const recordChanges = queueRecordChanges(readChangedRecords, LIVE_READ_DELAY_MS);
    const queueAccessReset = createAccessReset(apolloClient, router);
    const onMessage = (message: LiveMessage) => {
      if (message.type === "records.changed") recordChanges.add(message.records);
      else if (message.type === "session.changed") queueAccessReset();
    };
    const readEverything = () => {
      reconnecting = true;
      readPanel.requestNow();
    };
    const closeStream = openLiveStream(onMessage, readEverything);
    const stopDays = onNewDay(readEverything);
    return () => {
      recordChanges.dispose();
      readAppPage.dispose();
      readPanel.dispose();
      closeStream();
      stopDays();
    };
  }, [apolloClient, router, signedIn]);
}

/** Resets access one message at a time, so two store resets never overlap a route load. */
function createAccessReset(apolloClient: ApolloClient, router: ReturnType<typeof useRouter>) {
  let resets = Promise.resolve();
  return () => {
    forgetSession();
    const version = clearRecordListTotals();
    resets = resets
      .then(async () => {
        try {
          await router.invalidate();
          // Hidden queries may hold what the person may no longer read.
          await clearCacheForAccess(apolloClient);
        } finally {
          settleRecordListTotals(version);
        }
      })
      // The router shows a failed session or page load; later resets still run.
      .catch(() => undefined);
  };
}

/** Reads the open app page again, keeping it on screen when the server cannot answer, as during a deploy. */
async function refreshOpenPage(router: ReturnType<typeof useRouter>, apolloClient: ApolloClient) {
  const path = router.state.location.pathname;
  if (!router.state.matches.some(({ routeId }) => routeId === APP_PAGE_ROUTE_ID)) return;
  // The router shows a failed load instead of the page, so it only loads once the server answers.
  // The answer is not cached: a save meanwhile may have read a newer page.
  const answered = await apolloClient
    .query({ query: AppPageDocument, variables: { path }, fetchPolicy: "no-cache" })
    .then(
      () => true,
      () => false,
    );
  // The page reads from the cache first, so it is dropped to read from the server, now or when shown next.
  evictRecord(apolloClient.cache, "AppPage", path);
  if (!answered) return;
  await router.invalidate({
    filter: ({ routeId }) => routeId === APP_PAGE_ROUTE_ID,
    // Keep the current page mounted while its new data loads.
    forcePending: false,
  });
}

/**
 * Opens this tab's live stream and reopens it when dropped, even after an error reply, which makes
 * the browser give up, such as a proxy's during a deploy. Returns what closes it.
 */
function openLiveStream(
  onMessage: (message: LiveMessage) => void,
  onReopened: () => void,
): () => void {
  let dropped = false;
  let stream: EventSource;
  let reopen: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    stream = new EventSource(`/api/live?tab=${TAB_ID}`);
    stream.onmessage = (event: MessageEvent<string>) =>
      onMessage(JSON.parse(event.data) as LiveMessage);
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

/** Whether a change names the record the open task's approval is about, so the panel reads again. */
function namesOpenApproval(
  apolloClient: ApolloClient,
  matches: readonly TaskPanelMatch[],
  records: readonly ChangedRecord[],
): boolean {
  const taskId = openTaskId(matches);
  if (!taskId) return false;
  const panel = apolloClient.readQuery<TaskPanelQuery>({
    query: TaskPanelDocument,
    variables: { id: taskId },
  });
  const subject = panel?.task?.approval;
  const { recordId } = subject ?? {};
  // The viewer may not read the subject, which the panel shows without it.
  if (!subject?.recordType || !recordId) return false;
  const recordType = recordTypeOf(subject.recordType);
  return records.some((record) => namesSubject(record, recordType, recordId));
}

/** Whether a change is of this record: its type, and its id when the message names one. */
function namesSubject(record: ChangedRecord, recordType: string, recordId: string): boolean {
  return record.type === recordType && (record.id === undefined || record.id === recordId);
}

/** The stored record type behind the id a client names it by: `EMPLOYEE` is `employee`, a module's stays. */
function recordTypeOf(publicId: string): string {
  return publicId.includes(".") ? publicId : publicId.toLowerCase();
}

/** The task whose panel is open over the task list, if any. */
function openTaskId(matches: readonly TaskPanelMatch[]): string | null {
  const panel = matches.find(({ routeId }) => routeId === TASK_PANEL_ROUTE_ID);
  if (!panel || !("taskId" in panel.params)) return null;
  return typeof panel.params.taskId === "string" ? panel.params.taskId : null;
}

/** Reads one task's panel again as the viewer, without joining a read already on its way. */
function readTaskPanel(apolloClient: ApolloClient, taskId: string): Promise<unknown> {
  return apolloClient.query({
    query: TaskPanelDocument,
    variables: { id: taskId },
    // A new read: one already in flight may have read the record before it changed.
    fetchPolicy: "network-only",
    context: { queryDeduplication: false },
  });
}
