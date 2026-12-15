import { useMemo } from "react";

import { t } from "../../copy";
import { usePreviewText } from "../previewText";
import { csvPreviewRows, MAX_PREVIEW_ROWS } from "./csvPreviewRows";

type Props = { url: string; sizeBytes: number };

/** A CSV attachment drawn as a table of its first rows, read from its authorized URL when it opens. */
export function CsvAttachmentPreview({ url, sizeBytes }: Props) {
  const text = usePreviewText(url, sizeBytes);
  const preview = useMemo(
    () => (text === null || text === undefined ? text : csvPreviewRows(text)),
    [text],
  );
  if (preview === null) {
    return (
      <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {t("filePreview.csvUnavailable")}
      </p>
    );
  }
  if (preview === undefined) return null;
  return (
    <div className="flex-1 overflow-auto p-4">
      {preview.truncated && (
        <p className="mb-3 text-sm text-muted-foreground">
          {t("filePreview.csvTruncated", { rows: String(MAX_PREVIEW_ROWS) })}
        </p>
      )}
      <table className="border-collapse text-sm">
        <tbody>
          {preview.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="max-w-72 border border-border px-2 py-1 align-top break-words whitespace-pre-wrap"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
