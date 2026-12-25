import { DownloadSimple } from "@phosphor-icons/react";
import { useState } from "react";
import { saveFile } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentPlugin } from "./agentPlugin";

type Props = { client: AgentPluginClient };

/** Downloading is safe even if another agent already has access. */
export function PluginDownload({ client }: Props) {
  const [failed, setFailed] = useState(false);

  function download() {
    try {
      const workspace = new URL(window.location.origin);
      const bytes = agentPlugin(client, workspace);
      saveFile(
        `broccoli-${client.toLowerCase()}-${workspace.hostname}.zip`,
        new Blob([bytes], { type: "application/zip" }),
      );
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <Button className="min-h-11 max-w-full whitespace-normal" onClick={download}>
        <DownloadSimple aria-hidden />
        {t("mcpAgents.plugin.download", {
          client: t(client === "CHATGPT" ? "mcpAgents.tabs.chatgpt" : "mcpAgents.tabs.claude"),
        })}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("mcpAgents.plugin.failed")}
        </p>
      )}
    </>
  );
}
