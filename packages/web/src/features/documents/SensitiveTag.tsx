import { Lock } from "@phosphor-icons/react";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** Marks a category that access to all documents does not reach. */
export function SensitiveTag() {
  return (
    <StatusPill tone="NEUTRAL" className="gap-1">
      <Lock aria-hidden size={11} />
      {t("documents.folders.sensitive")}
    </StatusPill>
  );
}
