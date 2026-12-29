import { DownloadSimple } from "@phosphor-icons/react";

import { t } from "../../copy";
import { dateTimeText } from "../../format";
import { Button } from "../../ui";
import { authorNameOf } from "../authorNameOf";
import { recordCountText, type RecordWords } from "./exportText";
import { FramedTable } from "./FramedTable";
import type { PastExport } from "./usePastExports";

type Props = {
  exports: readonly PastExport[];
  words: RecordWords;
  downloadingId: string | null;
  onDownload: (id: string) => void;
};

/** Past exports as a table, or on a phone as a list with an icon to download each. */
export function PastExportList(props: Props) {
  if (props.exports.length === 0) {
    return <p className="text-muted-foreground">{t("exports.pastEmpty")}</p>;
  }
  return (
    <>
      <PastExportTable {...props} />
      <PastExportRows {...props} />
    </>
  );
}

function PastExportTable({ exports, words, downloadingId, onDownload }: Props) {
  return (
    <FramedTable headers={COLUMNS.map((column) => t(column))} className="max-md:hidden">
      {exports.map(({ id, label, recordCount, exportedBy, exportedAt }) => (
        <tr key={id}>
          <td className="font-medium">{label}</td>
          <td className="whitespace-nowrap">{recordCountText(recordCount, words)}</td>
          <td>{authorNameOf(exportedBy)}</td>
          <td className="whitespace-nowrap">{dateTimeText(exportedAt)}</td>
          <td>
            <Button
              variant="outline"
              size="sm"
              aria-label={t("exports.downloadAgainFormat", { format: label })}
              disabled={downloadingId !== null}
              onClick={() => onDownload(id)}
            >
              {t(id === downloadingId ? "exports.downloading" : "exports.downloadAgain")}
            </Button>
          </td>
        </tr>
      ))}
    </FramedTable>
  );
}

function PastExportRows({ exports, words, downloadingId, onDownload }: Props) {
  return (
    <ul className="divide-y divide-border border-y border-border md:hidden">
      {exports.map(({ id, label, recordCount, exportedBy, exportedAt }) => (
        <li key={id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{label}</p>
            <p className="text-[13px] text-muted-foreground">
              {recordCountText(recordCount, words)} · {dateTimeText(exportedAt)}
            </p>
            <p className="text-[13px] text-muted-foreground">{authorNameOf(exportedBy)}</p>
          </div>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={t("exports.downloadAgainFormat", { format: label })}
            disabled={downloadingId !== null}
            onClick={() => onDownload(id)}
          >
            <DownloadSimple aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}

const COLUMNS = [
  "exports.format",
  "exports.columnRecords",
  "exports.columnBy",
  "exports.columnWhen",
  "exports.columnFile",
] as const;
