import { FileX, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { Button, Skeleton, TableState } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { PageRecord } from "./usePageRecord";

/** Why a page's record does not show yet: loading, refused, missing, or failed with a retry. */
export function RecordUnavailable({
  record,
}: {
  record: Exclude<PageRecord, { status: "ready" }>;
}) {
  switch (record.status) {
    case "loading":
      return <Skeleton className="h-24 w-full rounded-xl" />;
    case "refused":
      return <TableState icon={LockSimple} title={t("processes.record.refused")} />;
    case "missing":
      return <TableState icon={FileX} title={t("processes.record.missing")} />;
    case "failed":
      return (
        <TableState
          icon={WarningCircle}
          isError
          title={t("processes.record.loadFailed")}
          action={
            <Button variant="outline" size="sm" onClick={record.retry}>
              {t("processes.list.retry")}
            </Button>
          }
        />
      );
  }
}
