import { useLazyQuery, useQuery, useReactiveVar } from "@apollo/client/react";
import { Robot } from "@phosphor-icons/react";
import { useEffect, useReducer, useRef, useState } from "react";

import { recordListsRevision } from "@/apollo";
import {
  AgentTokensDocument,
  YourAgentActivityDocument,
  YourAgentActivityHistoryDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import "./agentActivity.css";
import { agentActivityShowsCallers } from "../agentActivityLabel";
import { AgentActivityError } from "./AgentActivityError";
import { AgentActivityList } from "./AgentActivityList";
import { AgentActivityLoading } from "./AgentActivityLoading";
import {
  ACTIVITY_MAX_RETAINED_CALLS,
  filterRecentAgentActivityCalls,
  isRecentAgentActivityCall,
  mergeAgentActivityPage,
} from "./agentActivityPage";
import {
  type AgentActivityCall,
  groupAgentActivity,
  mergeAgentActivityCalls,
} from "./agentActivityRows";
import { agentActivityNextTimeChange } from "./agentActivityTime";
import { PromptIdea } from "./PromptIdea";
import { useAgentActivityLive } from "./useAgentActivityLive";

/** Rows that fit the bounded box; a longer list ends with the 30-day note. */
const FITTED_ROWS = 7;
const NO_OLDER: OlderState = {
  calls: [],
  hasNextPage: false,
  endCursor: null,
  loaded: false,
  pendingId: null,
  failed: false,
};

type OlderState = {
  calls: AgentActivityCall[];
  hasNextPage: boolean;
  endCursor: string | null;
  loaded: boolean;
  pendingId: number | null;
  failed: boolean;
};

type StoredPage = {
  signature: string;
  calls: AgentActivityCall[];
  hasNextPage: boolean;
  endCursor: string | null;
};

const NO_STORED_PAGE: StoredPage = {
  signature: "",
  calls: [],
  hasNextPage: false,
  endCursor: null,
};

type Props = {
  /** The connected agent's name; absent for a person with tokens only. */
  client?: string;
  /** Who the agent acts as: the person's name, or their email without an employee. */
  personName: string;
  /** Shows token activity when there is no connected agent; hidden without tokens or calls. */
  tokenOnly?: boolean;
};

/** One Recent activity list: stored calls on arrival, new calls at the top, and older pages on request. */
export function AgentActivity({ client, personName, tokenOnly = false }: Props) {
  const { data, error, refetch } = useQuery(YourAgentActivityDocument);
  const { data: tokenData } = useQuery(AgentTokensDocument, { skip: !tokenOnly });
  const [readOlder] = useLazyQuery(YourAgentActivityHistoryDocument, {
    // Older pages are read once for Show older; a live nudge must not refetch them.
    fetchPolicy: "no-cache",
  });
  const [older, setOlder] = useState<OlderState>(NO_OLDER);
  const [storedPage, setStoredPage] = useState<StoredPage>(NO_STORED_PAGE);
  const { freshCalls, arrival, announcement } = useAgentActivityLive(data);
  const revision = useReactiveVar(recordListsRevision);
  const revisionSeen = useRef(revision);
  const olderRequestSeq = useRef(0);
  const now = new Date();
  const page = data?.myAgentActivity;
  const pageCalls = page?.edges.map(({ node }) => node) ?? [];
  const pageSignature = pageCalls.map(({ id }) => id).join("|");
  const pageUpdate =
    data && pageSignature !== storedPage.signature
      ? mergeAgentActivityPage(pageCalls, storedPage.calls, ACTIVITY_MAX_RETAINED_CALLS)
      : null;
  if (pageUpdate) {
    const keepContinuation = pageUpdate.overlaps && storedPage.calls.length > 0;
    setStoredPage({
      signature: pageSignature,
      calls: pageUpdate.calls,
      hasNextPage: keepContinuation
        ? storedPage.hasNextPage
        : (page?.pageInfo.hasNextPage ?? false),
      endCursor: keepContinuation ? storedPage.endCursor : (page?.pageInfo.endCursor ?? null),
    });
    if (!pageUpdate.overlaps) {
      if (older !== NO_OLDER) setOlder(NO_OLDER);
    }
  }
  const retainedOlder = pageUpdate && !pageUpdate.overlaps ? [] : older.calls;
  const calls = mergeAgentActivityCalls(
    pageUpdate ? pageUpdate.calls : storedPage.calls,
    retainedOlder,
  );
  const recentCalls = filterRecentAgentActivityCalls(calls, now);
  const rows = groupAgentActivity(recentCalls, personName);
  const showCallers = agentActivityShowsCallers(recentCalls, personName, client);
  const hasTokens = (tokenData?.myAgentTokens.edges.length ?? 0) > 0;
  const hasTokenCalls = recentCalls.some(({ tokenName }) => tokenName !== null);
  const hasNextPage = older.loaded ? older.hasNextPage : storedPage.hasNextPage;
  const nextCursor = older.loaded ? older.endCursor : storedPage.endCursor;
  const oldestCall = (older.loaded ? older.calls : pageCalls).at(-1);
  const continuationRecent =
    oldestCall === undefined || isRecentAgentActivityCall(oldestCall.calledAt, now);
  const hasMoreRecentPages = hasNextPage && continuationRecent;
  const canLoadOlder = hasMoreRecentPages && nextCursor !== null;
  const showEnd =
    !hasMoreRecentPages && rows.length > 0 && (older.loaded || rows.length > FITTED_ROWS);
  const isEmpty = Boolean(data) && recentCalls.length === 0;
  const showSection = !tokenOnly || hasTokens || hasTokenCalls || hasMoreRecentPages;
  const loadingOlder = older.pendingId !== null;
  const olderFailed = older.failed;
  const [, refreshClock] = useReducer((count: number) => count + 1, 0);
  const nextTimeChange = agentActivityNextTimeChange(recentCalls, now);

  useEffect(() => {
    if (nextTimeChange === null) return;
    const timer = window.setTimeout(refreshClock, Math.max(50, nextTimeChange + 50));
    return () => window.clearTimeout(timer);
  }, [nextTimeChange]);

  useEffect(() => {
    if (revision === revisionSeen.current) return;
    revisionSeen.current = revision;
    // A failed read holds no cached fields for the live nudge to mark stale, so retry it here.
    if (error && !data) void refetch().catch(() => undefined);
  }, [data, error, refetch, revision]);

  const showOlderCalls = () => {
    if (!nextCursor || older.pendingId !== null) return;
    const requestId = ++olderRequestSeq.current;
    setOlder((current) => ({ ...current, pendingId: requestId, failed: false }));
    void readOlder({ variables: { after: nextCursor } }).then(
      ({ data: olderData }) => {
        setOlder((current) => {
          if (current.pendingId !== requestId) return current;
          const connection = olderData?.myAgentActivity;
          if (!connection) return { ...current, pendingId: null, failed: true };
          return {
            calls: mergeAgentActivityCalls(
              current.calls,
              connection.edges.map(({ node }) => node),
            ),
            hasNextPage: connection.pageInfo.hasNextPage,
            endCursor: connection.pageInfo.endCursor,
            loaded: true,
            pendingId: null,
            failed: false,
          };
        });
      },
      () =>
        setOlder((current) =>
          current.pendingId === requestId ? { ...current, pendingId: null, failed: true } : current,
        ),
    );
  };

  if (!showSection) return null;

  return (
    <section aria-labelledby="agent-activity" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="agent-activity" className="text-[15px] leading-[22px] font-semibold">
          {t("mcpAgents.activity.title")}
        </h2>
        {!isEmpty && (
          <span className="agent-activity-muted text-[12.5px] leading-[18px]">
            {t("mcpAgents.activity.range")}
          </span>
        )}
      </div>
      {!data && error ? (
        <AgentActivityError onRetry={() => void refetch().catch(() => undefined)} />
      ) : !data ? (
        <AgentActivityLoading />
      ) : isEmpty ? (
        tokenOnly ? (
          <p className="agent-activity-muted rounded-2xl border border-dashed px-6 py-5 text-sm">
            {t("mcpAgents.activity.tokenEmpty")}
          </p>
        ) : (
          <div className="flex flex-col items-start gap-3.5 rounded-2xl border border-dashed p-7">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-deep">
              <Robot size={20} aria-hidden />
            </span>
            <p className="text-base font-semibold">
              {t("mcpAgents.activity.empty", {
                client: client ?? t("mcpAgents.unnamedClient"),
              })}
            </p>
            <PromptIdea text={t("mcpAgents.prompts.tasks")} />
          </div>
        )
      ) : (
        <AgentActivityList
          rows={rows}
          showCallers={showCallers}
          now={now}
          freshCalls={freshCalls}
          arrival={arrival}
          hasOlder={canLoadOlder}
          loadingOlder={loadingOlder}
          olderFailed={olderFailed}
          onShowOlder={showOlderCalls}
          showEnd={showEnd}
        />
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement && <span key={announcement.id}>{announcement.text}</span>}
      </p>
    </section>
  );
}
