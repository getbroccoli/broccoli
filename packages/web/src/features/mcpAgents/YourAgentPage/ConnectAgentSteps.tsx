import { Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { ClientCommand } from "./ClientCommand";
import { CopyableText } from "./CopyableText";
import { WaitingForAgent } from "./WaitingForAgent";
import { PluginSetup } from "./PluginSetup";

type Props = {
  /** The MCP address the person pastes into their agent. */
  address: string;
};

/** How to connect each kind of agent, as tabs. */
export function ConnectAgentSteps({ address }: Props) {
  const https = address.startsWith("https://");
  return (
    <Tabs defaultValue="claude" className="gap-4">
      <TabsList aria-label={t("mcpAgents.tabs.label")} className="overflow-x-auto">
        <TabsTab value="claude" className="whitespace-nowrap">
          {t("mcpAgents.tabs.claude")}
        </TabsTab>
        <TabsTab value="chatgpt" className="whitespace-nowrap">
          {t("mcpAgents.tabs.chatgpt")}
        </TabsTab>
        <TabsTab value="cli" className="whitespace-nowrap">
          {t("mcpAgents.tabs.cli")}
        </TabsTab>
      </TabsList>
      {(["CLAUDE", "CHATGPT"] as const).map((client) => (
        <TabsPanel key={client} value={client.toLowerCase()} className="flex flex-col gap-4">
          {https ? (
            <>
              <PluginSetup client={client} address={address} />
              <WaitingForAgent />
            </>
          ) : (
            <p className="rounded-lg bg-app-backdrop px-3 py-2 text-sm">
              {t("mcpAgents.plugin.needsHttps")}
            </p>
          )}
        </TabsPanel>
      ))}
      <TabsPanel value="cli" className="flex flex-col gap-4">
        <ClientCommand
          client={t("mcpAgents.cli.claudeCode")}
          line={`claude mcp add --transport http broccoli ${address}`}
          then={t("mcpAgents.cli.claudeCodeThen")}
        />
        <ClientCommand
          client={t("mcpAgents.cli.codex")}
          line={`codex mcp add broccoli --url ${address}`}
          then={t("mcpAgents.cli.codexThen")}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t("mcpAgents.address.label")}</span>
          <CopyableText text={address} />
          <p className={noteClass}>{t("mcpAgents.cli.other")}</p>
        </div>
        <WaitingForAgent />
      </TabsPanel>
    </Tabs>
  );
}

const noteClass = "text-xs leading-relaxed text-muted-foreground";
