import { ArrowSquareOut } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

const PLUGINS_URL = "https://chatgpt.com/plugins";

type Props = { address: string };

/** Leave a direct link available if the browser blocks copying or opening a new tab. */
export function OpenChatGPT({ address }: Props) {
  const { copy, copied, copyFailed } = useCopyToClipboard();
  const [started, setStarted] = useState(false);

  async function start() {
    const success = await copy(address);
    setStarted(true);
    if (success) window.open(PLUGINS_URL, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <Button className="min-h-11 max-w-full whitespace-normal" onClick={() => void start()}>
        {t("mcpAgents.chatgpt.start")}
        <ArrowSquareOut aria-hidden />
      </Button>
      <span role="status">
        {copied && t("mcpAgents.chatgpt.copied")}
        {copyFailed && t("mcpAgents.chatgpt.copyByHand")}
      </span>
      {started && (
        <a
          href={PLUGINS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
        >
          {t("mcpAgents.chatgpt.open")}
          <ArrowSquareOut aria-hidden />
        </a>
      )}
    </div>
  );
}
