import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { noStore } from "../../files";
import { HTTP_STATUS_OF } from "../../sendApplicationError";
import { asBrowserUser, type SecurityResolver } from "../../security";
import { IMPORT_MAX_COLUMNS, IMPORT_MAX_ROWS, type RecordImportService } from "../app";
import { jsonBody } from "./jsonBody";

/** The route path under the `/api` the server mounts this router at. */
const ROUTE = "/record-imports";

/** Large enough for a list of thousands of records, as Setup's staff files. */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
/** The rows of a 5 MiB file, sent back as JSON with their quotes and commas. */
const MAX_BODY_BYTES = 16 * 1024 * 1024;
const parseJsonBody = jsonBody(MAX_BODY_BYTES);
/** Far more than a person importing files by hand needs. */
export const IMPORT_REQUESTS_PER_MINUTE = 30;

const recordTypeSchema = z.string().min(1);

/** Each field's column, counted from 0. */
export const importMappingSchema = z.record(
  z.string(),
  z
    .number()
    .int()
    .min(0)
    .max(IMPORT_MAX_COLUMNS - 1),
);

const rowsBodySchema = z
  .object({
    recordType: recordTypeSchema,
    mapping: importMappingSchema,
    rows: z.array(z.array(z.string()).max(IMPORT_MAX_COLUMNS)).max(IMPORT_MAX_ROWS),
  })
  .strict();

/**
 * The record import routes under `/api`, each answering as JSON and never cached:
 * `POST /record-imports/file?recordType=` takes a CSV or Excel file as the raw body and answers its
 * columns, rows and suggested mapping; `POST /record-imports/review` answers every row's problems
 * and the new linked records the import creates; `POST /record-imports/create` creates the
 * rows without problems.
 */
export function recordImportRouter(
  imports: RecordImportService,
  resolveSecurity: SecurityResolver,
): express.Router {
  const limit = rateLimit({
    windowMs: 60_000,
    limit: IMPORT_REQUESTS_PER_MINUTE,
    keyGenerator: (_request, response) => contextOf(response).user?.userId ?? "system",
  });
  // Security comes before the body, so a request without a session never gets memory for it.
  const signedIn = [noStore, asBrowserUser(resolveSecurity), limit];
  return express
    .Router()
    .post(
      `${ROUTE}/file`,
      ...signedIn,
      // The content decides how the file is read, so any Content-Type is read.
      express.raw({ type: () => true, limit: MAX_IMPORT_FILE_BYTES }),
      async (request, response) => {
        const recordType = recordTypeSchema.safeParse(request.query.recordType);
        if (!recordType.success) throw invalidInput([{ field: "recordType", code: "invalid" }]);
        // Without a body Express leaves `body` unset; an empty file is refused like any other.
        const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
        response.json(
          await imports.readFile(contextOf(response), recordType.data as RecordType, bytes),
        );
      },
    )
    .post(`${ROUTE}/review`, ...signedIn, parseJsonBody, async (request, response) => {
      const { recordType, ...input } = rowsOf(request.body);
      response.json(await imports.review(contextOf(response), recordType, input));
    })
    .post(`${ROUTE}/create`, ...signedIn, parseJsonBody, async (request, response) => {
      const { recordType, ...input } = rowsOf(request.body);
      response.json(await imports.create(contextOf(response), recordType, input));
    })
    .use(importErrorHandler);
}

function contextOf(response: express.Response): SecurityContext {
  return response.locals.ctx as SecurityContext;
}

function rowsOf(body: unknown) {
  const parsed = rowsBodySchema.safeParse(body);
  if (!parsed.success) throw invalidInput([{ field: "body", code: "invalid" }]);
  return { ...parsed.data, recordType: parsed.data.recordType as RecordType };
}

/** Answers a refusal as `{ code, fieldErrors }` and a file too large as 413; passes on the rest. */
const importErrorHandler: express.ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (isTooLarge(error)) {
    response.status(413).json({ code: "TOO_LARGE" });
    return;
  }
  if (error instanceof ApplicationError) {
    response
      .status(HTTP_STATUS_OF[error.code])
      .json({ code: error.code, fieldErrors: error.fieldErrors });
    return;
  }
  next(error);
};

/** A file over its limit, or rows sent back over theirs. */
function isTooLarge(error: unknown): boolean {
  if (error instanceof ApplicationError) {
    return error.fieldErrors.some(({ code }) => code === "too_large");
  }
  return (error as { status?: unknown }).status === 413;
}
