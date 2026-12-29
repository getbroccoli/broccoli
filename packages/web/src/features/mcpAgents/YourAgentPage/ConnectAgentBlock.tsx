import { Terminal } from "@phosphor-icons/react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AgentAppPanel } from "./AgentAppPanel";
import { AGENT_APPS, agentAppOf } from "./agentApps";
import { AgentMark } from "./AgentMark";
import { CommandLinePanel } from "./CommandLinePanel";
import { SecureAddressNeeded } from "./SecureAddressNeeded";

type Props = {
  /** The agent the person had last; its tab opens first. */
  lastClient?: string | null;
};

/** The card a person follows to connect their agent: one tab for each kind. */
export function ConnectAgentBlock({ lastClient }: Props) {
  // The address the browser is on: the one an agent's connection is issued for.
  const address = `${window.location.origin}/api/mcp`;
  const secure = window.location.protocol === "https:";
  const firstTab = lastClient ? (agentAppOf(lastClient) ?? "COMMAND_LINE") : "CLAUDE";
  return (
    <Tabs defaultValue={firstTab} className="gap-0 overflow-hidden rounded-2xl border">
      <TabsList
        aria-label={t("mcpAgents.tabs.label")}
        className="gap-1 px-4 max-sm:justify-between max-sm:px-2"
      >
        {APPS.map((client) => (
          <TabsTab key={client} value={client} className={tabClass}>
            <AgentMark client={AGENT_APPS[client].name} size={16} />
            {AGENT_APPS[client].name}
          </TabsTab>
        ))}
        <TabsTab value="COMMAND_LINE" className={tabClass}>
          <Terminal size={16} aria-hidden />
          <span className="max-sm:hidden">{t("mcpAgents.tabs.cli")}</span>
          <span className="sm:hidden">{t("mcpAgents.tabs.cliShort")}</span>
        </TabsTab>
      </TabsList>
      {APPS.map((client) => (
        <TabsPanel key={client} value={client}>
          {secure ? (
            <AgentAppPanel client={client} address={address} />
          ) : (
            <SecureAddressNeeded client={AGENT_APPS[client].name} />
          )}
        </TabsPanel>
      ))}
      {/* An agent on this computer also reaches an address without HTTPS. */}
      <TabsPanel value="COMMAND_LINE">
        <CommandLinePanel address={address} />
      </TabsPanel>
    </Tabs>
  );
}

const APPS = ["CLAUDE", "CHATGPT"] as const;

const tabClass =
  "flex h-12 items-center gap-2 px-2 pb-0 whitespace-nowrap focus-visible:ring-inset data-active:font-semibold";
