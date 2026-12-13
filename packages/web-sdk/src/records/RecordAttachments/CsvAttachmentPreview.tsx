import { useEffect, useState } from "react";

import { t } from "../../copy";
import { csvPreviewRows, MAX_PREVIEW_ROWS } from "./csvPreviewRows";

/** The most bytes of a CSV the preview reads, enough for a spreadsheet's first rows. */
const MAX_PREVIEW_BYTES = 256 * 1024;

type Props = { url: string; sizeBytes: number };

/** A CSV attachment drawn as a table of its first rows, read from its authorized URL when it opens. */
export function CsvAttachmentPreview({ url, sizeBytes }: Props) {
  const [preview, setPreview] = useState<ReturnType<typeof csvPreviewRows>>();
  const oversized = sizeBytes > MAX_PREVIEW_BYTES;

  useEffect(() => {
    if (oversized) return;
    const request = new AbortController();
    void readCsvRows(url, request.signal).then(
      (parsed) => {
        if (!request.signal.aborted) setPreview(parsed);
      },
      () => {
        if (!request.signal.aborted) setPreview(null);
      },
    );
    return () => request.abort();
  }, [url, oversized]);

  if (oversized || preview === null) {
    return (
      <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {t("filePreview.csvUnavailable")}
      </p>
    );
  }
  if (!preview) return null;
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

/** The rows of the CSV at the authorized URL, or null when its answer is missing, too big or malformed. */
async function readCsvRows(
  url: string,
  signal: AbortSignal,
): Promise<ReturnType<typeof csvPreviewRows>> {
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  const bytes = await readCappedBytes(response, signal);
  return bytes ? csvPreviewRows(new TextDecoder().decode(bytes)) : null;
}

/** Reads the body up to the preview's cap, cancelling the stream once it passes it. */
async function readCappedBytes(
  response: Response,
  signal: AbortSignal,
): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (declared > MAX_PREVIEW_BYTES || !response.body) {
    void response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (signal.aborted) return null;
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PREVIEW_BYTES) {
      void reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
