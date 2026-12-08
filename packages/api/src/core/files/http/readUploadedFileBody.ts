import express from "express";
import type { Logger } from "@broccoli/sdk";

import { MAX_UPLOADED_FILE_BYTES } from "../domain";

/**
 * Reads an uploaded file's body exactly as sent, up to the limit, with no content encoding. The
 * caller has checked the rights and the name before this runs; a body over the limit is refused
 * without reading the rest.
 */
export const readUploadedFileBody: express.RequestHandler = express.raw({
  type: () => true,
  limit: MAX_UPLOADED_FILE_BYTES,
  inflate: false,
});

/** Answers the upload body parser's refusals with the route's error shape; other failures pass on. */
export function uploadedFileBodyErrors(logger: Logger): express.ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const type = (error as { type?: unknown }).type;
    if (type === "entity.too.large") {
      refuseUploadedFileBody(response, logger, 413, "too_large", UPLOADED_FILE_TOO_LARGE);
      return;
    }
    if (type === "encoding.unsupported") {
      refuseUploadedFileBody(response, logger, 415, "encoded_body", UPLOADED_FILE_ENCODED);
      return;
    }
    if (type === "request.aborted") {
      return;
    }
    next(error);
  };
}

const UPLOADED_FILE_TOO_LARGE = "This file is larger than 10 MB.";
const UPLOADED_FILE_ENCODED = "Upload the file without compression.";

function refuseUploadedFileBody(
  response: express.Response,
  logger: Logger,
  status: 413 | 415,
  code: string,
  message: string,
): void {
  logger.warn({ reason: code }, "Uploaded file body refused");
  response.status(status).json({ error: message, code });
}
