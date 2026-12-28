import express from "express";
import { z } from "zod";
import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type DownloadedFile, noStore, sendDownload } from "../../files";
import { asBrowserUser, type SecurityResolver } from "../../security";
import type { RecordExportFormatService, RecordPortService } from "../app";
import {
  EXPORT_MAX_ROWS,
  EXPORT_TOO_MANY_ROWS_MESSAGE,
  type RecordExportRefusal,
  recordExportRefusalOf,
} from "../domain";
import { jsonBody } from "./jsonBody";

/** The route path under the `/api` the server mounts this router at. */
const ROUTE = "/record-exports";

/** 10,000 record ids to export and as many to leave out fit inside this JSON bound. */
const MAX_BODY_BYTES = 1024 * 1024;

/** Says how many of a past export's records its new file is missing. */
const MISSING_RECORDS_HEADER = "X-Missing-Records";

/** Sent with the download; `sendDownload` sets the same string as Content-Type. */
const CSV_MIME_TYPE = "text/csv; charset=utf-8";
const TEXT_MIME_TYPE = "text/plain; charset=utf-8";

/** How a refused export answers: its status and its sentence; null sends the refusal's own. */
const REFUSALS = {
  too_many_rows: [400, EXPORT_TOO_MANY_ROWS_MESSAGE],
  invalid_input: [400, "The export request is invalid."],
  unauthenticated: [401, "Sign in to continue."],
  forbidden: [403, "You cannot export these records."],
  blocked: [409, null],
  not_found: [404, null],
  failed: [500, "Couldn’t export this list. Try again."],
} as const satisfies Record<RecordExportRefusal | "failed", readonly [number, string | null]>;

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

const listSchema = z.strictObject({
  filter: z.array(exportFilterSchema).max(20).nullish(),
  search: z.string().nullish(),
  order: z
    .object({ field: z.string().min(1), direction: z.enum(["ASC", "DESC"]) })
    .strict()
    .nullish(),
});

const listExportSchema = listSchema.extend({
  recordType: z.string().min(1),
  fields: z.array(z.string()).nullish(),
});

const recordIdsSchema = z.array(z.string().min(1)).max(EXPORT_MAX_ROWS);

const formatExportSchema = listSchema.extend({
  format: z.string().min(1).describe("One that recordExportFormats names, such as acme.fleet.csv."),
  inputsJson: z
    .record(z.string(), z.string())
    .nullish()
    .describe("An answer to each of the format's inputs, by name; a date is YYYY-MM-DD."),
  recordIds: recordIdsSchema
    .nullish()
    .describe("The records to export; without them the list's conditions pick them."),
  includeExported: z
    .boolean()
    .nullish()
    .describe("Whether records an earlier export in this format held go in again."),
  leaveOutRecordIds: recordIdsSchema.nullish(),
});

/** A list with its own columns, or records in a registered format. */
export const exportBodySchema = z.union([listExportSchema, formatExportSchema]);

/** What the export routes and the agent's export operation make files with. */
export interface RecordExportServices {
  port: RecordPortService;
  exportFormats: RecordExportFormatService;
}

/**
 * The export routes under `/api`: `POST /api/record-exports` downloads the caller's readable
 * records as a CSV file or in a registered format, and `POST /api/record-exports/:exportId/file`
 * downloads a past export again. Every answer is never cached.
 */
export function recordExportRouter(
  services: RecordExportServices,
  resolveSecurity: SecurityResolver,
): express.Router {
  return express
    .Router()
    .post(
      ROUTE,
      noStore,
      asBrowserUser(resolveSecurity),
      jsonBody(MAX_BODY_BYTES),
      sendExport(services),
    )
    .post(
      `${ROUTE}/:exportId/file`,
      noStore,
      asBrowserUser(resolveSecurity),
      sendPastExport(services.exportFormats),
    )
    .use(exportErrorHandler());
}

/** Reads the request, exports the records and sends the file as its answer. */
function sendExport(services: RecordExportServices): express.RequestHandler {
  return async (request, response) => {
    const parsed = exportBodySchema.safeParse(request.body);
    if (!parsed.success) throw invalidInput([{ field: "body", code: "invalid" }]);
    const ctx = response.locals.ctx as SecurityContext;
    sendDownload(await exportedFile(services, ctx, parsed.data), response);
  };
}

/** Makes a past export's file anew and says how many of its records are missing. */
function sendPastExport(exportFormats: RecordExportFormatService): express.RequestHandler {
  return async (request, response) => {
    const exportId = parseUuid(String(request.params.exportId));
    if (!exportId) throw new ApplicationError("NOT_FOUND", "This export is gone.");
    const ctx = response.locals.ctx as SecurityContext;
    const { missingCount, ...file } = await exportFormats.downloadAgain(ctx, exportId);
    response.set(MISSING_RECORDS_HEADER, String(missingCount));
    sendDownload(downloadOf(file), response);
  };
}

/** The file a parsed export body asks for. */
export async function exportedFile(
  { port, exportFormats }: RecordExportServices,
  ctx: SecurityContext,
  body: z.infer<typeof exportBodySchema>,
): Promise<DownloadedFile> {
  if ("format" in body) {
    return downloadOf(await exportFormats.download(ctx, body));
  }
  const { recordType, ...input } = body;
  return downloadOf(await port.exportRecords(ctx, recordType as RecordType, input));
}

/** An export as the file it downloads as. */
function downloadOf({ name, text }: { name: string; text: string }): DownloadedFile {
  const mimeType = name.endsWith(".csv") ? CSV_MIME_TYPE : TEXT_MIME_TYPE;
  return { name, mimeType, content: Buffer.from(text, "utf8") };
}

/** Answers the route's refusals as `{ error, code }`, and anything else as a masked failure. */
function exportErrorHandler(): express.ErrorRequestHandler {
  return (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const reason = recordExportRefusalOf(error) ?? "failed";
    const [status, message] = REFUSALS[reason];
    response.status(status).json({ error: message ?? (error as Error).message, code: reason });
  };
}
