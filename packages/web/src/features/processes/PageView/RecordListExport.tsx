import { DownloadSimple } from "@phosphor-icons/react";
import { TableToolbarButton } from "@getbroccoli/web-sdk/ui";
import { toast } from "sonner";
import { useState } from "react";

import { t } from "@/i18n";
import { postJson } from "@/lib/postJson";

import {
  filenameOf,
  recordExportErrorKeyOf,
  recordExportRequestOf,
} from "./recordListExportRequest";
import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { recordType: string; list: RecordListToolbarList };

/** The list's Export CSV button: posts its current conditions and columns, then downloads the file. */
export function RecordListExport({ recordType, list }: Props) {
  const [busy, setBusy] = useState(false);

  const exportList = async () => {
    if (busy) return;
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
      const blob = await response.blob();
      downloadBlob(blob, filenameOf(response.headers.get("content-disposition")) ?? "records.csv");
    } catch {
      toast.error(t("processes.list.exportFailed"));
    } finally {
      setBusy(false);
    }
  };

  const label = t(busy ? "processes.list.exportingCsv" : "processes.list.exportCsv");
  return (
    <TableToolbarButton
      type="button"
      icon={<DownloadSimple aria-hidden />}
      label={label}
      disabled={busy}
      onClick={() => void exportList()}
    />
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
