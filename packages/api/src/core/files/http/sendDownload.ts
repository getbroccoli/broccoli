import type express from "express";

import type { StoredFile } from "../app";

/** How to send a file: saved as an attachment, or shown inline only in this origin's frames. */
export interface SendDownloadOptions {
  inline?: boolean;
}

/**
 * Answers with the file: its bytes, the stored MIME type, the sanitised name in both
 * `Content-Disposition` forms, private no-store caching, `nosniff`, a sandboxing CSP and same-origin
 * resource policy, and answers 404 for null. It checks no access: pass only a file the caller read
 * after its own checks.
 */
export function sendDownload(
  file: (StoredFile & { name: string }) | null,
  response: express.Response,
  { inline = false }: SendDownloadOptions = {},
): void {
  if (!file) {
    response.sendStatus(404);
    return;
  }
  response.attachment(file.name);
  if (inline) {
    response.set("Content-Disposition", inlineDisposition(response.get("Content-Disposition")!));
  }
  response
    .type(file.mimeType)
    .set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": inline
        ? "default-src 'none'; sandbox; frame-ancestors 'self'"
        : "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    })
    .send(file.content);
}

/** The attachment disposition Express encoded, shown inline; only the leading word changes. */
function inlineDisposition(attachment: string): string {
  return attachment.replace(/^attachment/, "inline");
}
