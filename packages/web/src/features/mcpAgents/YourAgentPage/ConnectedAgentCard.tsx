import { useState } from "react";
import { Button, StatusPill } from "@getbroccoli/web-sdk/ui";

import type { YourAgentQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentChanges } from "../agentChanges";
import { agentParts } from "../agentParts";
import { AgentActivity } from "./AgentActivity";
import { isRecentAgentActivityCall } from "./agentActivityPage";
import { lastUsedTime } from "./agentActivityTime";
import { agentAppOf } from "./agentApps";
import { AgentTile } from "./AgentTile";
import { DisconnectAgentDialog } from "./DisconnectAgentDialog";
import { SharePluginCard } from "./SharePluginCard";
import { TryAgent } from "./TryAgent";
import { useAgentActivityClock } from "./useAgentActivityLive";

type Props = {
  connection: NonNullable<YourAgentQuery["myAgentConnection"]>;
  /** Who the agent acts as: the person's name, or their email without an employee. */
  personName: string;
};

/** The person's connected agent with Disconnect, a question to try until it answers, and its recent activity. */
export function ConnectedAgentCard({ connection, personName }: Props) {
  const parts = agentParts.useParts();
  const [confirming, setConfirming] = useState(false);
  const now = new Date();
  const { lastAnsweredAt } = connection;
  // An older connection may have answered before the 30 days the API remembers.
  const untried = !lastAnsweredAt && isRecentAgentActivityCall(connection.connectedAt, now);
  useAgentActivityClock(lastAnsweredAt ? [{ calledAt: lastAnsweredAt }] : [], now);
  const client = connection.clientName ?? t("mcpAgents.unnamedClient");
  const facts = [
    t("mcpAgents.connected.actsAs", { name: personName }),
    connection.canChangeThings
      ? t("mcpAgents.connected.canChangeThings", { changes: agentChanges(parts) })
      : t("mcpAgents.connected.canRead"),
    ...(lastAnsweredAt
      ? [t("mcpAgents.connected.lastUsed", { when: lastUsedTime(lastAnsweredAt, now) })]
      : []),
  ];
  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t("mcpAgents.connected.label")} className="rounded-2xl border">
        <div className="flex flex-wrap items-center gap-3 px-6 py-5 max-sm:px-4">
          <AgentTile client={client} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-base font-semibold wrap-anywhere">{client}</span>
              <StatusPill tone="POSITIVE">{t("mcpAgents.connected.badge")}</StatusPill>
            </div>
            <span className="text-[12.5px] text-muted-foreground">{facts.join(" · ")}</span>
          </div>
          <Button
            variant="outline"
            className="h-9 max-sm:h-11 max-sm:w-full"
            onClick={() => setConfirming(true)}
          >
            {t("mcpAgents.disconnect.open")}
          </Button>
        </div>
        {untried && <TryAgent client={client} />}
      </section>
      {untried && agentAppOf(client) === "CHATGPT" && <SharePluginCard />}
      <AgentActivity caller="CONNECTED_AGENT" />
      <DisconnectAgentDialog
        open={confirming}
        onOpenChange={setConfirming}
        connection={{ id: connection.id, client }}
      />
    </div>
  );
}
