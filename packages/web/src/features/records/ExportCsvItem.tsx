import { DownloadSimple } from "@phosphor-icons/react";
import { downloadExport } from "@getbroccoli/web-sdk/records";
import { DropdownMenuItem } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { t } from "@/i18n";

type Props = {
  /** What to post for the records the list shows now; null when it has said why it can't. */
  readRequest: () => object | Promise<object | null>;
};

/** "Export CSV" in a list's "…" menu, which stays open until the file is there. */
export function ExportCsvItem({ readRequest }: Props) {
  const [busy, setBusy] = useState(false);

  const exportCsv = async () => {
    setBusy(true);
    await downloadExport("/api/record-exports", readRequest());
    setBusy(false);
  };

  return (
    <DropdownMenuItem disabled={busy} closeOnClick={false} onClick={() => void exportCsv()}>
      <DownloadSimple aria-hidden />
      {t(busy ? "processes.list.exportingCsv" : "processes.list.exportCsv")}
    </DropdownMenuItem>
  );
}
