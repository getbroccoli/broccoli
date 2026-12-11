import { ChatTeardrop, Check, Copy } from "@phosphor-icons/react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

type Props = { text: string; copyable: boolean };

/** One change to ask an agent for, quoted, or with Copy once the agent is connected. */
export function StudioAsk({ text, copyable }: Props) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <li
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-xl border text-sm",
        copyable ? "bg-background py-1.5 pr-1.5 pl-3.5" : "bg-app-backdrop px-3.5 py-2.5",
      )}
    >
      <ChatTeardrop size={18} aria-hidden className="shrink-0 text-brand" />
      <span className="min-w-0 flex-1 select-text">{copyable ? text : `“${text}”`}</span>
      {copyable && (
        <Button
          className="shrink-0"
          aria-label={t("studio.ask.copy", { prompt: text })}
          onClick={() => void copy(text)}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t("mcpAgents.address.copied") : t("mcpAgents.address.copy")}
        </Button>
      )}
    </li>
  );
}
