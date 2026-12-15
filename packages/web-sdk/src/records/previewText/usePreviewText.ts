import { useEffect, useState } from "react";

import { fitsPreviewSize, readPreviewText } from "./previewText";

/**
 * The text of a previewed file at `url`: undefined while it loads, null when it cannot be shown,
 * otherwise its text. A file whose known size passes the cap skips the request.
 */
export function usePreviewText(url: string, sizeBytes?: number): string | null | undefined {
  const [read, setRead] = useState<{ url: string; text: string | null }>();
  const [shownUrl, setShownUrl] = useState(url);
  const oversized = sizeBytes !== undefined && !fitsPreviewSize(sizeBytes);
  if (shownUrl !== url) {
    setShownUrl(url);
    setRead(undefined);
  }
  useEffect(() => {
    if (oversized || url === "") return;
    const request = new AbortController();
    void readPreviewText(url, request.signal).then(
      (text) => {
        if (!request.signal.aborted) setRead({ url, text });
      },
      () => {
        if (!request.signal.aborted) setRead({ url, text: null });
      },
    );
    return () => request.abort();
  }, [url, oversized]);
  if (oversized) return null;
  return read?.url === url ? read.text : undefined;
}
