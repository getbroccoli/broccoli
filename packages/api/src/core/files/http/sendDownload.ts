import type express from "express";

import type { StoredFile } from "../app";

/**
 * Answers with the file as a download: its bytes, the stored MIME type, the sanitised name in both
 * `Content-Disposition` forms, private no-store caching, `nosniff`, a sandboxing CSP and same-origin
 * resource policy, and answers 404 for null. It checks no access: pass only a file the caller read
 * after its own checks.
 */
export function sendDownload(
  file: (StoredFile & { name: string }) | null,
  response: express.Response,
): void {
  if (!file) {
    response.sendStatus(404);
    return;
  }
  response
    .attachment(file.name)
    .type(file.mimeType)
    .set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    })
    .send(file.content);
}
