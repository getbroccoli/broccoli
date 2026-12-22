import type express from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { MAX_UPLOADED_FILE_BYTES } from "../domain";

/** Enough for a large batch of small files added at once, one request each. */
const UPLOADS_PER_PERSON_PER_MINUTE = 120;

/** How a refused upload answers: its status and its sentence. */
const REFUSALS = {
  too_large: [413, "This file is larger than 10 MB."],
  encoded_body: [415, "Upload the file without compression."],
  rate_limited: [429, "Too many uploads. Try again later."],
} as const satisfies Record<string, readonly [number, string]>;

export type UploadRefusalReason = keyof typeof REFUSALS;

/**
 * Refuses a declared body over the limit before the parser reads it, so an unfinished request
 * still gets its 413; the parser alone would drain the request first.
 */
export function refuseOversizedBody(logger: Logger): express.RequestHandler {
  return (request, response, next) => {
    const length = Number(request.headers["content-length"]);
    if (Number.isFinite(length) && length > MAX_UPLOADED_FILE_BYTES) {
      refuseUpload(response, logger, "too_large");
      return;
    }
    next();
  };
}

/** A rate-limit token per person, after the session and query, before any right is checked. */
export function uploadRateLimit(logger: Logger): express.RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: UPLOADS_PER_PERSON_PER_MINUTE,
    keyGenerator: (_request, response) => userOf(response).userId,
    handler: (_request, response) => refuseUpload(response, logger, "rate_limited"),
  });
}

/** Answers `{ error, code }` with the reason's status, and logs the reason alone. */
export function refuseUpload(
  response: express.Response,
  logger: Logger,
  reason: UploadRefusalReason,
): void {
  const [status, sentence] = REFUSALS[reason];
  logger.warn({ reason }, "Uploaded file refused");
  response.status(status).json({ error: sentence, code: reason });
}

/** The upload caller, which the session or ticket step set before the rate limiter runs. */
function userOf(response: express.Response): { userId: string } {
  return (response.locals.ctx as SecurityContext | undefined)?.user ?? { userId: "setup" };
}
