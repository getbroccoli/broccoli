import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import { AgentTokensDocument, type AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { AgentActivity, useAgentActivityClock, useAgentActivityRefresh } from "../YourAgentPage";
import { AgentTokenRow } from "./AgentTokenRow";
import { CreateAgentTokenDialog } from "./CreateAgentTokenDialog";
import { NoAgentTokens } from "./NoAgentTokens";
import { RevokeAgentTokenDialog } from "./RevokeAgentTokenDialog";

type Token = AgentTokensQuery["myAgentTokens"]["edges"][number]["node"];

/** The person's tokens for scripts and agents that run without them, and what those did. */
export function AgentTokensPage() {
  const { data, error, loading, refetch } = useQuery(AgentTokensDocument, {
    // No nudge marks tokens stale when one is used, so a visit reads them again.
    fetchPolicy: "cache-and-network",
    context: { queryDeduplication: false },
  });
  // A call changes its token's "Last used".
  useAgentActivityRefresh(loading, refetch);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Token | null>(null);
  const options = data?.agentTokenOptions;
  const tokens = data?.myAgentTokens.edges.map(({ node }) => node) ?? [];
  useAgentActivityClock(
    tokens.flatMap(({ lastUsedAt }) => (lastUsedAt ? [{ calledAt: lastUsedAt }] : [])),
    new Date(),
  );
  const createButton = (className: string) => (
    <Button className={cn("h-9", className)} disabled={!options} onClick={() => setCreating(true)}>
      {t("mcpAgents.tokens.create")}
    </Button>
  );

  return (
    <div className="flex max-w-2xl flex-col">
      <PageHeader
        title={t("mcpAgents.tokens.title")}
        description={t("mcpAgents.tokens.description")}
        actions={createButton("max-sm:hidden")}
      />
      {/* On a phone the button follows the text that explains tokens. */}
      {createButton("-mt-3 mb-6 h-11 w-full sm:hidden")}
      <div className="flex flex-col gap-6">
        {error && !data && (
          <p role="alert" className="text-sm text-destructive">
            {t("mcpAgents.tokens.loadFailed")}
          </p>
        )}
        {data && tokens.length === 0 && <NoAgentTokens />}
        {tokens.length > 0 && (
          <ul
            aria-label={t("mcpAgents.tokens.title")}
            className="flex flex-col divide-y divide-border rounded-2xl border border-border"
          >
            {tokens.map((token) => (
              <AgentTokenRow
                key={token.id}
                token={token}
                areas={options?.areas ?? []}
                onRevoke={() => setRevoking(token)}
              />
            ))}
          </ul>
        )}
        <AgentActivity caller="AGENT_TOKEN" />
      </div>
      {creating && options && (
        <CreateAgentTokenDialog open options={options} onOpenChange={setCreating} />
      )}
      {revoking && <RevokeAgentTokenDialog token={revoking} onClose={() => setRevoking(null)} />}
    </div>
  );
}
