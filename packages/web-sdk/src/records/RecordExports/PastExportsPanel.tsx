import { ClockCounterClockwise } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";

import { t } from "../../copy";
import { Button, Drawer, DrawerHeader, SheetClose, Skeleton } from "../../ui";
import { downloadExport } from "./downloadExport";
import { missingRecordsText, type RecordWords } from "./exportText";
import { PastExportList } from "./PastExportList";
import { usePastExports } from "./usePastExports";

type Props = { recordType: string; words: RecordWords; onClose: () => void };

/** The exports made of a record type, each of which can be made again from today's records. */
export function PastExportsPanel({ recordType, words, onClose }: Props) {
  const { exports, loading, failed, retry, loadMore } = usePastExports(recordType);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const downloadAgain = async (id: string) => {
    setDownloadingId(id);
    const missing = await downloadExport(`/api/record-exports/${encodeURIComponent(id)}/file`);
    setDownloadingId(null);
    if (missing) toast.warning(missingRecordsText(missing));
  };

  return (
    <Drawer onClose={onClose}>
      <DrawerHeader
        icon={<ClockCounterClockwise className="size-5" />}
        title={t("exports.pastTitle", { records: words.other })}
      />
      <div className="subtle-scrollbar flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-6 text-sm">
        <p className="text-muted-foreground">{t("exports.filesNotKept")}</p>
        {exports ? (
          <PastExportList
            exports={exports}
            words={words}
            downloadingId={downloadingId}
            onDownload={(id) => void downloadAgain(id)}
          />
        ) : failed ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            {t("exports.pastFailed")}
            <Button variant="outline" size="sm" onClick={retry}>
              {t("drawer.retry")}
            </Button>
          </div>
        ) : (
          <Skeleton className="h-40 w-full shrink-0" />
        )}
        {loadMore && (
          <Button
            variant="outline"
            size="sm"
            className="self-center"
            disabled={loading}
            onClick={() => void loadMore().catch(() => toast.error(t("exports.pastFailed")))}
          >
            {t("exports.more")}
          </Button>
        )}
      </div>
      <footer className="flex justify-end border-t border-border px-6 py-3">
        <SheetClose render={<Button type="button" variant="outline" />}>
          {t("drawer.close")}
        </SheetClose>
      </footer>
    </Drawer>
  );
}
