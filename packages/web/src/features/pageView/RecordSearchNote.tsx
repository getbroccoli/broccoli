import { t } from "@/i18n";

import type { useRecordSearch } from "./useRecordSearch";

type Props = Pick<ReturnType<typeof useRecordSearch>, "records" | "settled" | "failed">;

/** The line below a record search's results when it failed or found nothing. */
export function RecordSearchNote({ records, settled, failed }: Props) {
  if (failed) {
    return (
      <p className="px-2 py-1.5 text-xs text-destructive" role="status">
        {t("processes.form.recordsFailed")}
      </p>
    );
  }
  if (!settled || records.length > 0) return null;
  return (
    <p className="px-2 py-1.5 text-xs text-muted-foreground" role="status">
      {t("processes.form.noRecords")}
    </p>
  );
}
