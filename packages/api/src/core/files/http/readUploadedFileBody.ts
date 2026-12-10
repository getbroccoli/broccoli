import express from "express";
import type { Logger } from "@getbroccoli/sdk";

import { MAX_UPLOADED_FILE_BYTES } from "../domain";
import { refuseUpload } from "./uploadRefusals";

/**
 * Reads an uploaded file's body exactly as sent, up to the limit, with no content encoding. The
 * caller has checked the rights and the name before this runs; a body over the limit is refused
 * with 413.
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
      refuseUpload(response, logger, "too_large");
      return;
    }
    if (type === "encoding.unsupported") {
      refuseUpload(response, logger, "encoded_body");
      return;
    }
    if (type === "request.aborted") {
      return;
    }
    next(error);
  };
}
