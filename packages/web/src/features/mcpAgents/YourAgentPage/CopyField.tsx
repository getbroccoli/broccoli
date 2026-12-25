import type { ReactNode } from "react";

import { t } from "@/i18n";

type Props = {
  text: string;
  /** The browser refused the clipboard: the text is selected to copy by hand. */
  copyFailed: boolean;
  /** The button that copies the text. */
  children: ReactNode;
};

/** Text to paste elsewhere beside its copy button; stacked on a phone. */
export function CopyField({ text, copyFailed, children }: Props) {
  return (
    <div className="flex min-w-0 gap-2 max-sm:flex-col">
      {copyFailed ? (
        <textarea
          rows={1}
          readOnly
          value={text}
          aria-label={t("mcpAgents.address.copyByHand")}
          ref={(element) => element?.select()}
          onFocus={(event) => event.currentTarget.select()}
          className="field-sizing-content min-h-9 min-w-0 flex-1 resize-none rounded-lg border bg-muted px-3 py-2 font-mono text-xs wrap-anywhere max-sm:min-h-11"
        />
      ) : (
        <code className="flex min-h-9 min-w-0 flex-1 items-center rounded-lg bg-muted px-3 py-2 text-xs wrap-anywhere select-all max-sm:min-h-11">
          {text}
        </code>
      )}
      {children}
    </div>
  );
}
