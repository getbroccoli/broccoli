import { WarningCircle } from "@phosphor-icons/react";
import { Button, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** A document table's load failure, with a retry of the read. */
export function DocumentsLoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <TableState
      isError
      icon={WarningCircle}
      title={t("documents.section.error")}
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t("documents.section.retry")}
        </Button>
      }
    />
  );
}
