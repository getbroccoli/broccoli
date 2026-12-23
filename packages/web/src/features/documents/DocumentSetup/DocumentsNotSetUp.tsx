import { File } from "@phosphor-icons/react";
import { TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** What everyone who cannot set documents up sees until HR has. */
export function DocumentsNotSetUp() {
  return (
    <TableState
      icon={File}
      title={t("documents.notSetUp.title")}
      action={<p className="text-sm text-muted-foreground">{t("documents.notSetUp.hint")}</p>}
    />
  );
}
