import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

type Props = {
  text: string;
  /** The copy button's accessible name, such as "Copy command". */
  copyLabel?: string;
  variant?: "default" | "outline";
};

/** Text to paste elsewhere, with Copy; where the browser refuses the clipboard, the text is selected instead. */
export function CopyableText({ text, copyLabel, variant }: Props) {
  const { copied, copyFailed, copy } = useCopyToClipboard();
  return (
    <div className="flex min-w-0 gap-2">
      {copyFailed ? (
        <textarea
          rows={2}
          readOnly
          value={text}
          aria-label={t("mcpAgents.address.copyByHand")}
          ref={(element) => element?.select()}
          onFocus={(event) => event.currentTarget.select()}
          className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none rounded-lg border bg-app-backdrop px-2 py-2 font-mono text-xs wrap-anywhere"
        />
      ) : (
        <code className="flex min-h-10 min-w-0 flex-1 items-center rounded-lg border bg-app-backdrop px-2 py-2 text-xs wrap-anywhere select-all">
          {text}
        </code>
      )}
      <Button
        variant={variant}
        className="h-10 shrink-0"
        aria-label={copyLabel}
        onClick={() => void copy(text)}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? t("mcpAgents.address.copied") : t("mcpAgents.address.copy")}
      </Button>
    </div>
  );
}
