import { useLazyQuery, useQuery, useReactiveVar } from "@apollo/client/react";
import { ArrowClockwise, Robot, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useReducer, useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { recordListsRevision } from "@/apollo";
import {
  AgentTokensDocument,
  YourAgentActivityDocument,
  YourAgentActivityHistoryDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import "./agentActivity.css";
import { agentActivityAnnouncement, agentActivityHasMixedCallers } from "../agentActivityLabel";
import { type ActivityArrival, AgentActivityList } from "./AgentActivityList";
import { AgentActivityLoading } from "./AgentActivityLoading";
import {
  type AgentActivityCall,
  groupAgentActivity,
  mergeAgentActivityCalls,
} from "./agentActivityRows";
import { PromptIdea } from "./PromptIdea";

/** How long a new answered row keeps its tint. */
const TINT_MS = 1_200;
/** How often the list's readable times refresh. */
const TICK_MS = 1_000;
/** Rows that fit the bounded box; a longer list ends with the 30-day note. */
const FITTED_ROWS = 7;
const EMPTY_SET: ReadonlySet<string> = new Set();
const NO_OLDER: OlderState = { calls: [], hasNextPage: false, endCursor: null, loaded: false };

type OlderState = {
  calls: AgentActivityCall[];
  hasNextPage: boolean;
  endCursor: string | null;
  loaded: boolean;
};

type Announcement = { id: number; text: string };

type StoredPage = { signature: string; calls: AgentActivityCall[] };

const NO_STORED_PAGE: StoredPage = { signature: "", calls: [] };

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
  const [readOlder] = useLazyQuery(YourAgentActivityHistoryDocument);
  const [older, setOlder] = useState<OlderState>(NO_OLDER);
  const [storedPage, setStoredPage] = useState<StoredPage>(NO_STORED_PAGE);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [arrival, setArrival] = useState<ActivityArrival | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const seenIds = useRef<Set<string> | null>(null);
  const batchId = useRef(0);
  const revision = useReactiveVar(recordListsRevision);
  const revisionSeen = useRef(revision);
  useTicking();
  const now = new Date();
  const page = data?.myAgentActivity;
  const pageCalls = page?.edges.map(({ node }) => node) ?? [];
  const pageSignature = pageCalls.map(({ id }) => id).join("|");
  if (data && pageSignature !== storedPage.signature) {
    setStoredPage({
      signature: pageSignature,
      calls: mergeAgentActivityCalls(pageCalls, storedPage.calls),
    });
  }
  const calls = mergeAgentActivityCalls(pageCalls, storedPage.calls, older.calls);
  const rows = groupAgentActivity(calls, personName);
  const showCallers = agentActivityHasMixedCallers(calls, personName);
  const hasTokens = (tokenData?.myAgentTokens.edges.length ?? 0) > 0;
  const hasTokenCalls = calls.some(({ tokenName }) => tokenName !== null);
  const hasNextPage = older.loaded ? older.hasNextPage : (page?.pageInfo.hasNextPage ?? false);
  const nextCursor = older.loaded ? older.endCursor : (page?.pageInfo.endCursor ?? null);
  const canLoadOlder = hasNextPage && nextCursor !== null;
  const showEnd = !hasNextPage && rows.length > 0 && (older.loaded || rows.length > FITTED_ROWS);
  const isEmpty = Boolean(data) && calls.length === 0;

  useEffect(() => {
    if (!data) return;
    const latest = data.myAgentActivity.edges.map(({ node }) => node);
    const seen = seenIds.current;
    if (!seen) {
      seenIds.current = new Set(latest.map(({ id }) => id));
      return;
    }
    const added = latest.filter(({ id }) => !seen.has(id));
    if (added.length === 0) return;
    for (const { id } of added) seen.add(id);
    const answeredIds = added
      .filter(({ outcome }) => outcome === "ANSWERED_BY_BROCCOLI")
      .map(({ id }) => id);
    if (answeredIds.length > 0) {
      setFreshIds((current) => new Set([...current, ...answeredIds]));
    }
    batchId.current += 1;
    setAnnouncement({ id: batchId.current, text: agentActivityAnnouncement(added.length) });
    setArrival({ id: batchId.current, callIds: added.map(({ id }) => id) });
  }, [data]);

  useEffect(() => {
    if (freshIds.size === 0) return;
    const timer = window.setTimeout(() => setFreshIds(EMPTY_SET), TINT_MS);
    return () => window.clearTimeout(timer);
  }, [freshIds]);

  useEffect(() => {
    if (revision === revisionSeen.current) return;
    revisionSeen.current = revision;
    // A failed read holds no cached fields for the live nudge to mark stale, so retry it here.
    if (error && !data) void refetch().catch(() => undefined);
  }, [data, error, refetch, revision]);

  const showOlderCalls = () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    void readOlder({ variables: { after: nextCursor } })
      .then(
        ({ data: olderData }) => {
          const connection = olderData?.myAgentActivity;
          if (!connection) {
            setOlderFailed(true);
            return;
          }
          setOlder((current) => ({
            calls: mergeAgentActivityCalls(
              current.calls,
              connection.edges.map(({ node }) => node),
            ),
            hasNextPage: connection.pageInfo.hasNextPage,
            endCursor: connection.pageInfo.endCursor,
            loaded: true,
          }));
        },
        () => setOlderFailed(true),
      )
      .finally(() => setLoadingOlder(false));
  };

  if (tokenOnly && !hasTokens && !hasTokenCalls) return null;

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
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-border px-4 py-4"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
            <WarningCircle size={14} weight="bold" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-sm font-medium">
            {t("mcpAgents.activity.loadFailed")}
          </span>
          <Button
            variant="outline"
            className="max-sm:h-11"
            onClick={() => void refetch().catch(() => undefined)}
          >
            <ArrowClockwise size={13} aria-hidden />
            {t("mcpAgents.activity.tryAgain")}
          </Button>
        </div>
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
          freshCallIds={freshIds}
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

/** Renders the component again every second, so readable times keep up. */
function useTicking(): void {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
}
