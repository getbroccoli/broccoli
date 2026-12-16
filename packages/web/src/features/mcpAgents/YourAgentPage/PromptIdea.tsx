import { Check, Copy } from "@phosphor-icons/react";

import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

/** The first-use prompt, as a chip that copies it; the text stays selectable where the browser refuses the clipboard. */
export function PromptIdea({ text }: { text: string }) {
  const { copied, copy } = useCopyToClipboard();
  return (
    <button
      type="button"
      aria-label={t("mcpAgents.prompts.copy", { prompt: text })}
      onClick={() => void copy(text)}
      className="agent-activity-muted flex min-h-11 max-w-full items-center gap-1.5 rounded-full border bg-background px-3 text-left text-[12.5px] select-text hover:border-brand/40 hover:text-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring sm:min-h-[30px]"
    >
      <span>{t("mcpAgents.prompts.try", { prompt: text })}</span>
      {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
      <span className="font-semibold text-foreground">
        {copied ? t("mcpAgents.address.copied") : t("mcpAgents.address.copy")}
      </span>
    </button>
  );
}
