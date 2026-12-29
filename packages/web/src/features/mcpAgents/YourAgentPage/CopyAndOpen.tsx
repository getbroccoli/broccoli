import { ArrowSquareOut } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

import { AGENT_APPS } from "./agentApps";
import { CopyField } from "./CopyField";

type Props = {
  text: string;
  client: AgentPluginClient;
  /** The app's page to paste the text into. */
  url: string;
};

/** Text to paste into a chat app, with one button that copies it and opens the app. */
export function CopyAndOpen({ text, client, url }: Props) {
  const { copyFailed, copy } = useCopyToClipboard();
  const [started, setStarted] = useState(false);
  const { name } = AGENT_APPS[client];

  async function copyAndOpen() {
    const copied = await copy(text);
    setStarted(true);
    if (copied) window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-col gap-2">
      <CopyField text={text} copyFailed={copyFailed}>
        <Button className="h-9 max-sm:h-11" onClick={() => void copyAndOpen()}>
          {t("mcpAgents.address.copyAndOpen", { client: name })}
          <ArrowSquareOut aria-hidden />
        </Button>
      </CopyField>
      {/* The browser may refuse the clipboard or the new tab, so a plain link follows. */}
      <p role="status" className="text-[13px] text-muted-foreground empty:hidden">
        {started && (
          <>
            {t(copyFailed ? "mcpAgents.address.copyRefused" : "mcpAgents.address.notOpened")}{" "}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-2"
            >
              {t("mcpAgents.address.open", { client: name })}
            </a>
          </>
        )}
      </p>
    </div>
  );
}
