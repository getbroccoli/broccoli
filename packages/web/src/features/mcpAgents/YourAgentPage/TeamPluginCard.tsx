import { useRef, useState } from "react";
import { Button, StatusPill } from "@getbroccoli/web-sdk/ui";

import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { NumberedStep } from "@/lib/NumberedStep";

import { AGENT_APPS } from "./agentApps";
import { AgentTile } from "./AgentTile";
import { CopyAndOpen } from "./CopyAndOpen";
import { TeamPluginForm } from "./TeamPluginForm";

type Props = { client: AgentPluginClient; saved: string | null; address: string };

/** Setting one app up for the whole team: the steps until it is shared, then only its link to change. */
export function TeamPluginCard({ client, saved, address }: Props) {
  const [changing, setChanging] = useState(false);
  const { name, connectUrl } = AGENT_APPS[client];
  const card = useRef<HTMLElement>(null);
  function closeForm() {
    setChanging(false);
    // The focused form goes away with the save, so keyboard users continue from its card.
    card.current?.focus();
  }
  const form = <TeamPluginForm client={client} saved={saved} onSaved={closeForm} />;
  return (
    <section ref={card} tabIndex={-1} aria-label={name} className="rounded-2xl border outline-none">
      <div className="flex items-center gap-3 px-6 py-4 max-sm:px-4">
        <AgentTile client={name} />
        <h4 className="flex-1 text-base font-semibold">{name}</h4>
        {saved ? (
          <>
            <StatusPill tone="POSITIVE">{t("mcpAgents.plugin.isShared")}</StatusPill>
            <Button
              variant="outline"
              size="sm"
              className="max-sm:h-11"
              aria-expanded={changing}
              aria-label={t("mcpAgents.plugin.changeNamed", { client: name })}
              onClick={() => setChanging((open) => !open)}
            >
              {t("mcpAgents.plugin.change")}
            </Button>
          </>
        ) : (
          client === "CHATGPT" && (
            <span className="text-sm text-muted-foreground">{t("mcpAgents.plugin.notShared")}</span>
          )
        )}
      </div>
      {saved && changing && <div className="border-t p-6 max-sm:px-4 max-sm:py-5">{form}</div>}
      {!saved && (
        <ol className="flex flex-col gap-6 border-t p-6 max-sm:px-4 max-sm:py-5">
          {client === "CHATGPT" ? (
            <>
              <NumberedStep
                number={1}
                title={t("mcpAgents.plugin.create")}
                description={t("mcpAgents.plugin.createHow")}
              >
                <CopyAndOpen text={address} client={client} url={connectUrl} />
              </NumberedStep>
              <NumberedStep
                number={2}
                title={t("mcpAgents.plugin.share")}
                description={t("mcpAgents.plugin.shareHow")}
              />
              <NumberedStep number={3} title={t("mcpAgents.plugin.paste")}>
                {form}
              </NumberedStep>
            </>
          ) : (
            <>
              <NumberedStep
                number={1}
                title={t("mcpAgents.team.addClaude")}
                description={t("mcpAgents.team.addClaudeHow")}
              >
                <CopyAndOpen text={address} client={client} url={CLAUDE_ADMIN_URL} />
              </NumberedStep>
              <NumberedStep
                number={2}
                title={t("mcpAgents.team.connectClaude")}
                description={t("mcpAgents.team.connectClaudeHow")}
              />
            </>
          )}
        </ol>
      )}
    </section>
  );
}

/** Where a Claude Team or Enterprise owner adds a connector for everyone. */
const CLAUDE_ADMIN_URL = "https://claude.ai/admin-settings/connectors";
