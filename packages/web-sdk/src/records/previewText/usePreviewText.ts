import { useEffect, useState } from "react";

import { fitsPreviewSize, readPreviewText } from "./previewText";

/**
 * The text of a previewed file at `url`: undefined while it loads, null when it cannot be shown,
 * otherwise its text. A file whose known size passes the cap skips the request.
 */
export function usePreviewText(url: string, sizeBytes?: number): string | null | undefined {
  const [text, setText] = useState<string | null>();
  const oversized = sizeBytes !== undefined && !fitsPreviewSize(sizeBytes);
  useEffect(() => {
    if (oversized) return;
    const request = new AbortController();
    void readPreviewText(url, request.signal).then(
      (read) => {
        if (!request.signal.aborted) setText(read);
      },
      () => {
        if (!request.signal.aborted) setText(null);
      },
    );
    return () => request.abort();
  }, [url, oversized]);
  return oversized ? null : text;
}
