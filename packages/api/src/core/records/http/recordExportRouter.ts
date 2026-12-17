import express from "express";
import { z } from "zod";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { noStore, sendDownload } from "../../files";
import { asBrowserUser, type SecurityResolver } from "../../security";
import type { RecordPortService } from "../app";
import { ExportTooManyRowsError } from "../domain";

/** The route path under the `/api` the server mounts this router at. */
const ROUTE = "/record-exports";

/** A list's conditions and columns fit well inside this JSON bound. */
const MAX_BODY_BYTES = 256 * 1024;

/** Sent with the CSV download; `sendDownload` sets the same string as Content-Type. */
const CSV_MIME_TYPE = "text/csv; charset=utf-8";

/** How a refused export answers: its status and its sentence. */
const REFUSALS = {
  too_many_rows: [400, "This export has more than 10,000 rows. Narrow the filters and try again."],
  invalid_input: [400, "The export request is invalid."],
  unauthenticated: [401, "Sign in to continue."],
  forbidden: [403, "You cannot export these records."],
  failed: [500, "Couldn’t export this list. Try again."],
} as const satisfies Record<string, readonly [number, string]>;

type RefusalReason = keyof typeof REFUSALS;

const exportFilterSchema = z
  .object({
    field: z.string().min(1),
    equalsJson: z.unknown().optional(),
    inJson: z.array(z.unknown()).nullish(),
    notInJson: z.array(z.unknown()).nullish(),
    isEmpty: z.boolean().nullish(),
    fromJson: z.unknown().optional(),
    toJson: z.unknown().optional(),
    contains: z.string().nullish(),
    isMe: z.boolean().nullish(),
  })
  .strict();

const exportBodySchema = z
  .object({
    recordType: z.string().min(1),
    filter: z.array(exportFilterSchema).max(20).nullish(),
    search: z.string().nullish(),
    order: z
      .object({ field: z.string().min(1), direction: z.enum(["ASC", "DESC"]) })
      .strict()
      .nullish(),
    fields: z.array(z.string()).nullish(),
  })
  .strict();

/**
 * The record list export route under `/api`: `POST /api/record-exports` downloads the caller's
 * readable records that meet the list's conditions as a CSV file. Every answer is never cached.
 */
export function recordExportRouter(
  port: RecordPortService,
  resolveSecurity: SecurityResolver,
): express.Router {
  return express
    .Router()
    .post(ROUTE, noStore, asBrowserUser(resolveSecurity), parseJsonBody, sendExport(port))
    .use(exportErrorHandler());
}

/** Parses a bounded JSON body; anything else is refused as invalid export input. */
const parseJsonBody: express.RequestHandler = (request, response, next) => {
  const parse = express.json({ limit: MAX_BODY_BYTES, inflate: false });
  parse(request, response, (error?: unknown) => {
    if (error) next(invalidInput([{ field: "body", code: "invalid" }]));
    else next();
  });
};

/** Reads the request, exports the list and sends the CSV file as its answer. */
function sendExport(port: RecordPortService): express.RequestHandler {
  return async (request, response) => {
    const parsed = exportBodySchema.safeParse(request.body);
    if (!parsed.success) throw invalidInput([{ field: "body", code: "invalid" }]);
    const { filter, search, order, fields, recordType } = parsed.data;
    const exported = await port.exportRecords(
      response.locals.ctx as SecurityContext,
      recordType as RecordType,
      {
        filter: filter ?? undefined,
        search: search ?? undefined,
        order: order ?? undefined,
        fields: fields ?? undefined,
      },
    );
    sendDownload(
      {
        name: exported.name,
        mimeType: CSV_MIME_TYPE,
        content: Buffer.from(exported.text, "utf8"),
      },
      response,
    );
  };
}

/** Answers the route's refusals as `{ error, code }`, and anything else as a masked failure. */
function exportErrorHandler(): express.ErrorRequestHandler {
  return (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const reason = refusalOf(error);
    const [status, message] = REFUSALS[reason];
    response.status(status).json({ error: message, code: reason });
  };
}

function refusalOf(error: unknown): RefusalReason {
  if (error instanceof ExportTooManyRowsError) return "too_many_rows";
  if (error instanceof ApplicationError) {
    if (error.code === "UNAUTHENTICATED") return "unauthenticated";
    if (error.code === "FORBIDDEN") return "forbidden";
    if (error.code === "INVALID_INPUT") return "invalid_input";
  }
  return "failed";
}
