import { Robot } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { YourAgentQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentChanges } from "../agentAbilities";
import { AgentActivity } from "./AgentActivity";
import { dateAndTime } from "./dateAndTime";
import { isRecentAgentActivityCall } from "./agentActivityPage";
import { useAgentActivityClock } from "./useAgentActivityLive";
import { AgentWelcome } from "./AgentWelcome";
import { DisconnectAgentDialog } from "./DisconnectAgentDialog";
import { agentParts } from "../agentParts";

/** How long after granting access the page suggests a first call. */
const WELCOME_MS = 60 * 60 * 1000;

type Props = {
  connection: NonNullable<YourAgentQuery["myAgentConnection"]>;
  /** Who the agent acts as: the person's name, or their email without an employee. */
  personName: string;
};

/** The person's connected agent with Disconnect, a welcome right after connecting, and its recent activity. */
export function ConnectedAgentCard({ connection, personName }: Props) {
  const parts = agentParts.useParts();
  const [confirming, setConfirming] = useState(false);
  // Decided once per visit, so the welcome stays put while the person reads it.
  const [welcoming, setWelcoming] = useState(
    () => Date.now() - new Date(connection.connectedAt).getTime() < WELCOME_MS,
  );
  const now = new Date();
  const lastAnswer =
    connection.lastAnsweredAt && isRecentAgentActivityCall(connection.lastAnsweredAt, now)
      ? connection.lastAnsweredAt
      : null;
  useAgentActivityClock(lastAnswer ? [{ calledAt: lastAnswer }] : [], now);
  const client = connection.clientName ?? t("mcpAgents.unnamedClient");
  return (
    <div className="flex flex-col gap-7">
      <section
        aria-label={t("mcpAgents.connected.label")}
        className="overflow-hidden rounded-2xl border"
      >
        {welcoming && !connection.lastAnsweredAt && (
          <AgentWelcome client={client} onDismiss={() => setWelcoming(false)} />
        )}
        <div className="flex flex-wrap items-center gap-3 p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-deep">
            <Robot size={20} aria-hidden />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="truncate text-base font-semibold">{client}</span>
              <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-muted px-2 text-[11.5px] font-semibold">
                {t("mcpAgents.connected.badge")}
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {t("mcpAgents.connected.since", {
                name: personName,
                date: dateAndTime(connection.connectedAt),
              })}
              {" · "}
              {lastAnswer
                ? t("mcpAgents.connected.lastAnswer", {
                    date: dateAndTime(lastAnswer),
                  })
                : t("mcpAgents.connected.noAnswer")}
              {" · "}
              {connection.canChangeThings
                ? t("mcpAgents.connected.canChangeThings", { changes: agentChanges(parts) })
                : t("mcpAgents.connected.canRead")}
            </span>
          </div>
          <Button
            variant="outline"
            className="max-sm:h-11 max-sm:w-full"
            onClick={() => setConfirming(true)}
          >
            {t("mcpAgents.disconnect.open")}
          </Button>
        </div>
      </section>
      <AgentActivity client={client} personName={personName} />
      <DisconnectAgentDialog
        open={confirming}
        onOpenChange={setConfirming}
        connection={{ id: connection.id, client }}
      />
    </div>
  );
}
