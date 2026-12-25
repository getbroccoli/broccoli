import { useState } from "react";

import { t } from "@/i18n";

import { ClientCommand } from "./ClientCommand";
import { FootLink } from "./FootLink";
import { WaitingForAgent } from "./WaitingForAgent";

type Props = { address: string };

/** Connecting Claude Code, Codex or another agent that takes an address. */
export function CommandLinePanel({ address }: Props) {
  const [showsOther, setShowsOther] = useState(false);
  return (
    <>
      <div className="flex flex-col gap-6 p-6 max-sm:px-4 max-sm:py-5">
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
        {showsOther && (
          <ClientCommand
            client={t("mcpAgents.cli.other")}
            line={address}
            then={t("mcpAgents.cli.otherThen")}
          />
        )}
      </div>
      <WaitingForAgent client={t("mcpAgents.waiting.unnamed")}>
        <FootLink
          label={t("mcpAgents.cli.useOther")}
          expanded={showsOther}
          onClick={() => setShowsOther((shown) => !shown)}
        />
      </WaitingForAgent>
    </>
  );
}
