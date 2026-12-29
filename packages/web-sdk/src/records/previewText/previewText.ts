/** The most bytes of a previewed text file the browser reads. */
export const MAX_PREVIEW_BYTES = 256 * 1024;

/** Whether a known byte count fits the preview cap. */
export function fitsPreviewSize(bytes: number): boolean {
  return bytes <= MAX_PREVIEW_BYTES;
}

/** Whether a MIME type names Markdown, ignoring case and parameters. */
export function isMarkdownMimeType(mimeType: string): boolean {
  return (mimeType.split(";")[0] ?? "").trim().toLowerCase() === "text/markdown";
}

/** Reads a preview text file at its authorized URL, or null when it is missing, too big or unreadable. */
export async function readPreviewText(url: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(url, { signal, credentials: "same-origin", cache: "no-store" });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  const bytes = await readCappedBytes(response, signal);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/** Reads the body up to the preview cap, cancelling the stream once it passes it. */
async function readCappedBytes(
  response: Response,
  signal: AbortSignal,
): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (!fitsPreviewSize(declared) || !response.body) {
    await response.body?.cancel().catch(() => undefined);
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
    if (!fitsPreviewSize(total)) {
      await reader.cancel().catch(() => undefined);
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
