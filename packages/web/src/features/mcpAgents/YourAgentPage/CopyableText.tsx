import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useCopyToClipboard } from "@/lib/useCopyToClipboard";

import { CopyField } from "./CopyField";

type Props = {
  text: string;
  /** The copy button's accessible name, such as "Copy command". */
  copyLabel?: string;
};

/** Text to paste elsewhere, with Copy. */
export function CopyableText({ text, copyLabel }: Props) {
  const { copied, copyFailed, copy } = useCopyToClipboard();
  return (
    <CopyField text={text} copyFailed={copyFailed}>
      <Button
        variant="outline"
        className="h-9 max-sm:h-11"
        aria-label={copyLabel}
        onClick={() => void copy(text)}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? t("mcpAgents.address.copied") : t("mcpAgents.address.copy")}
      </Button>
    </CopyField>
  );
}
