import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { AgentTokensDocument, type AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AgentTokenRow } from "./AgentTokenRow";
import { CreateAgentTokenDialog } from "./CreateAgentTokenDialog";
import { RevokeAgentTokenDialog } from "./RevokeAgentTokenDialog";

type Token = AgentTokensQuery["myAgentTokens"]["edges"][number]["node"];

/** The person's tokens for agents that run without them: the list, creating one and revoking one. */
export function AgentTokensSection() {
  // Agent nudges re-read only open queries, so a hidden one reads afresh when shown.
  const { data, error } = useQuery(AgentTokensDocument, { fetchPolicy: "cache-and-network" });
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Token | null>(null);
  const options = data?.agentTokenOptions;
  const tokens = data?.myAgentTokens.edges.map(({ node }) => node) ?? [];

  return (
    <section aria-labelledby="agent-tokens" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="agent-tokens" className="text-[15px] font-semibold">
          {t("mcpAgents.tokens.title")}
        </h2>
        <Button
          className="ml-auto max-sm:w-full"
          disabled={!options}
          onClick={() => setCreating(true)}
        >
          {t("mcpAgents.tokens.create")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("mcpAgents.tokens.description")}</p>
      {error && !data && (
        <p role="alert" className="text-sm text-destructive">
          {t("mcpAgents.tokens.loadFailed")}
        </p>
      )}
      {data && tokens.length === 0 && (
        <p className="rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          {t("mcpAgents.tokens.empty")}
        </p>
      )}
      {tokens.length > 0 && (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border">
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
      {creating && options && (
        <CreateAgentTokenDialog open options={options} onOpenChange={setCreating} />
      )}
      {revoking && <RevokeAgentTokenDialog token={revoking} onClose={() => setRevoking(null)} />}
    </section>
  );
}
