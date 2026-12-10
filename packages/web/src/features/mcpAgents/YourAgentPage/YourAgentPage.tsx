import { useQuery } from "@apollo/client/react";
import { useEffect, useState } from "react";

import { YourAgentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { AgentTokensSection } from "../AgentTokens";
import { agentAbilities } from "../agentAbilities";
import { AgentActivity } from "./AgentActivity";
import { ConnectAgentBlock } from "./ConnectAgentBlock";
import { ConnectedAgentCard } from "./ConnectedAgentCard";
import { LastEndingNote } from "./LastEndingNote";
import { agentParts } from "../agentParts";

/** Where a person connects their own agent, sees it connected, and disconnects it. */
export function YourAgentPage() {
  // An agent connects in another tab or app, so the page never trusts what an earlier visit cached.
  const { data, error, refetch } = useQuery(YourAgentDocument, {
    fetchPolicy: "cache-and-network",
  });
  useRefetchOnFocus(refetch);
  // Calls from before this moment are history, not live.
  const [openedAt] = useState(Date.now);
  const parts = agentParts.useParts();
  const connection = data?.myAgentConnection;
  const ending = data?.myLastEndedAgentConnection;
  const me = data?.me;
  const employee = me?.employee;
  const personName = employee ? `${employee.firstName} ${employee.lastName}` : (me?.email ?? "");

  return (
    <div className="flex max-w-2xl flex-col">
      <PageHeader
        title={t("mcpAgents.page.title")}
        description={t("mcpAgents.page.description", { abilities: agentAbilities(parts) })}
      />
      {error && !data && (
        <p role="alert" className="text-sm text-destructive">
          {t("mcpAgents.page.failed")}
        </p>
      )}
      {data && connection && me && (
        <ConnectedAgentCard connection={connection} openedAt={openedAt} personName={personName} />
      )}
      {/* An agent connection stays the signed-in user's own, so it can't be made as someone else. */}
      {me?.actingAs && (
        <p className="text-sm text-muted-foreground">{t("mcpAgents.page.acting")}</p>
      )}
      {data && !connection && !me?.actingAs && (
        <div className="flex flex-col gap-6">
          {ending && <LastEndingNote ending={ending} />}
          <ConnectAgentBlock selfHosted={data.setup.mode === "SELF_HOSTED"} />
          <AgentActivity tokenOnly openedAt={openedAt} personName={personName} />
        </div>
      )}
      {data && me && !me.actingAs && (
        <div className="mt-8">
          <AgentTokensSection />
        </div>
      )}
    </div>
  );
}

/** Reads the page again when the person comes back to the window, such as after Allow. */
function useRefetchOnFocus(refetch: () => unknown): void {
  useEffect(() => {
    const onFocus = () => void refetch();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refetch]);
}
