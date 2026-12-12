import { useQuery } from "@apollo/client/react";
import { useEffect, useReducer, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { AgentTokensDocument, YourAgentActivityDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import "./agentActivity.css";
import { AgentActivityHistory } from "./AgentActivityHistory";
import { AgentActivityLine } from "./AgentActivityLine";
import { PromptIdeas } from "./PromptIdeas";

/** How often the lines' times ("12 seconds ago") read again. */
const TICK_MS = 1_000;

type Props = {
  /** The connected agent's name; unused for a person with tokens only. */
  client?: string;
  /** When the agent connected; an agent that replaced another lists only its own calls. */
  connectedAt?: string;
  /** When the page opened, in milliseconds. */
  openedAt: number;
  /** Who the agent acts as: the person's name, or their email without an employee. */
  personName: string;
  /** Shows a person's token calls when they have no connected agent; hidden without tokens or calls. */
  tokenOnly?: boolean;
};

/**
 * The calls the person's agent makes while the page is open, newest first, each as it happens;
 * calls from before the page opened show only under Show history. The shell's live stream reads the
 * list again on each call.
 * shortcut: the live list keeps a visit's newest 50 calls; page it too if a visit ever makes more.
 */
export function AgentActivity({
  client,
  connectedAt,
  openedAt,
  personName,
  tokenOnly = false,
}: Props) {
  // Agent nudges re-read only open queries, so a hidden one reads afresh when shown.
  const { data, error } = useQuery(YourAgentActivityDocument, { fetchPolicy: "network-only" });
  const { data: tokenData } = useQuery(AgentTokensDocument, {
    skip: !tokenOnly,
    // Agent nudges re-read only open queries, so a hidden one reads afresh when shown.
    fetchPolicy: "cache-and-network",
  });
  const lines = data?.myAgentActivity.edges.map(({ node }) => node);
  const hasTokens = (tokenData?.myAgentTokens.edges.length ?? 0) > 0;
  const hasTokenCalls = lines?.some(({ tokenName }) => tokenName !== null) ?? false;
  // The lines the first read finds from before the page opened; any later line is live.
  const [earlierIds, setEarlierIds] = useState<ReadonlySet<string>>();
  if (lines && !earlierIds) {
    setEarlierIds(
      new Set(lines.filter(({ calledAt }) => Date.parse(calledAt) < openedAt).map(({ id }) => id)),
    );
  }
  const [historyShown, setHistoryShown] = useState(false);
  useTicking();
  // A person with tokens has no connection to start from, so calls since the page opened are live.
  const since = connectedAt ?? new Date(openedAt).toISOString();
  const liveLines = earlierIds
    ? (lines ?? []).filter(({ id, calledAt }) => !earlierIds.has(id) && calledAt >= since)
    : [];
  // Earlier means from before the page opened and not live, so no clock skew shows a call twice.
  const liveIds = new Set(liveLines.map(({ id }) => id));
  const isEarlier = ({ id, calledAt }: { id: string; calledAt: string }) =>
    !liveIds.has(id) && Date.parse(calledAt) < openedAt;

  if (tokenOnly && !hasTokens && !hasTokenCalls) {
    return null;
  }

  return (
    <section aria-labelledby="agent-activity" className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <h2 id="agent-activity" className="text-[15px] font-semibold">
          {tokenOnly
            ? t("mcpAgents.activity.tokenTitle")
            : t("mcpAgents.activity.title", { client: client ?? t("mcpAgents.unnamedClient") })}
        </h2>
        {data && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-deep">
            {/* Remounts on each new line, so it pulses once. */}
            <span
              key={liveLines[0]?.id}
              aria-hidden
              className="agent-activity-pulse size-1.5 rounded-full bg-brand"
            />
            {t("mcpAgents.activity.live")}
          </span>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          aria-expanded={historyShown}
          onClick={() => setHistoryShown(!historyShown)}
        >
          {t(historyShown ? "mcpAgents.activity.hideHistory" : "mcpAgents.activity.showHistory")}
        </Button>
      </div>
      {error && !data ? (
        <p role="alert" className="text-sm text-destructive">
          {t("mcpAgents.activity.loadFailed")}
        </p>
      ) : (
        liveLines.length === 0 && (
          <div className="flex flex-col gap-3 rounded-2xl border border-dashed p-5">
            <p className="text-sm">
              {tokenOnly
                ? t("mcpAgents.activity.tokenEmpty")
                : t("mcpAgents.activity.empty", {
                    client: client ?? t("mcpAgents.unnamedClient"),
                  })}
            </p>
            {!tokenOnly && <PromptIdeas />}
          </div>
        )
      )}
      {(liveLines.length > 0 || historyShown) && (
        <div className="max-h-[340px] overflow-y-auto overscroll-contain rounded-2xl border">
          {liveLines.length > 0 && (
            <ol aria-live="polite" className="divide-y">
              {liveLines.map((line) => (
                <AgentActivityLine key={line.id} line={line} personName={personName} />
              ))}
            </ol>
          )}
          {historyShown && <AgentActivityHistory isEarlier={isEarlier} personName={personName} />}
        </div>
      )}
      {!tokenOnly && liveLines.length > 0 && <PromptIdeas />}
    </section>
  );
}

/** Renders the component again every second, so the lines' times keep up. */
function useTicking(): void {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
}
