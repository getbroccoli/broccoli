import { saveResponseFile } from "@getbroccoli/web-sdk/data";
import { useState } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";
import { postJson } from "@/lib/postJson";

import { recordExportErrorKeyOf, recordExportRequestOf } from "./recordListExportRequest";
import type { RecordListToolbarList } from "./recordListToolbar";

type Input = { recordType: string | undefined; list: RecordListToolbarList };

/** The list's Export CSV action: posts its current conditions and columns, then downloads the file. */
export function useRecordListExport({ recordType, list }: Input) {
  const [busy, setBusy] = useState(false);

  const exportList = async () => {
    if (!recordType || busy) return;
    setBusy(true);
    try {
      const request = recordExportRequestOf({
        recordType,
        filter: list.query.filter,
        chips: list.viewer.chipFilters,
        search: list.query.search,
        order: list.query.order,
        columns: list.query.columns,
      });
      const response = await postJson("/api/record-exports", request);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string } | null;
        toast.error(t(recordExportErrorKeyOf(body?.code)));
        return;
      }
      await saveResponseFile(response, "records.csv");
    } catch {
      toast.error(t("processes.list.exportFailed"));
    } finally {
      setBusy(false);
    }
  };

  return { busy, exportList };
}
