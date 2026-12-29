import type express from "express";

import type { StoredFile } from "../app";
import { NOT_COPIED_MESSAGE } from "../domain";

/**
 * Answers with the file, cached for good because a file never changes, or 404 for null. It
 * checks no access: pass only a file a module's use case read after its own checks.
 */
export function sendFile(file: StoredFile | null, response: express.Response): void {
  if (!file) {
    response.sendStatus(404);
    return;
  }
  if (file.content.length === 0) {
    response
      .status(404)
      .type("text/plain")
      .set("Cache-Control", "no-store")
      .send(NOT_COPIED_MESSAGE);
    return;
  }
  response
    .type(file.mimeType)
    .set({
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    })
    .send(file.content);
}
