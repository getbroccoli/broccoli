import express from "express";
import { z } from "zod";
import { invalidInput } from "@getbroccoli/sdk";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type DownloadedFile, noStore, sendDownload } from "../../files";
import { asBrowserUser, type SecurityResolver } from "../../security";
import type { RecordPortService } from "../app";
import { EXPORT_TOO_MANY_ROWS_MESSAGE, recordExportRefusalOf } from "../domain";
import { jsonBody } from "./jsonBody";

/** The route path under the `/api` the server mounts this router at. */
const ROUTE = "/record-exports";

/** A list's conditions and columns fit well inside this JSON bound. */
const MAX_BODY_BYTES = 256 * 1024;

/** Sent with the CSV download; `sendDownload` sets the same string as Content-Type. */
const CSV_MIME_TYPE = "text/csv; charset=utf-8";

/** How a refused export answers: its status and its sentence. */
const REFUSALS = {
  too_many_rows: [400, EXPORT_TOO_MANY_ROWS_MESSAGE],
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

export const exportBodySchema = z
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
    .post(
      ROUTE,
      noStore,
      asBrowserUser(resolveSecurity),
      jsonBody(MAX_BODY_BYTES),
      sendExport(port),
    )
    .use(exportErrorHandler());
}

/** Reads the request, exports the list and sends the CSV file as its answer. */
function sendExport(port: RecordPortService): express.RequestHandler {
  return async (request, response) => {
    const parsed = exportBodySchema.safeParse(request.body);
    if (!parsed.success) throw invalidInput([{ field: "body", code: "invalid" }]);
    const { recordType, input } = exportInputOf(parsed.data);
    const ctx = response.locals.ctx as SecurityContext;
    sendDownload(csvDownloadOf(await port.exportRecords(ctx, recordType, input)), response);
  };
}

/** The parsed body as the export's input, an absent condition left out. */
export function exportInputOf(body: z.infer<typeof exportBodySchema>) {
  const { filter, search, order, fields, recordType } = body;
  return {
    recordType: recordType as RecordType,
    input: {
      filter: filter ?? undefined,
      search: search ?? undefined,
      order: order ?? undefined,
      fields: fields ?? undefined,
    },
  };
}

/** An export as the CSV file it downloads as. */
export function csvDownloadOf({ name, text }: { name: string; text: string }): DownloadedFile {
  return { name, mimeType: CSV_MIME_TYPE, content: Buffer.from(text, "utf8") };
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
  return recordExportRefusalOf(error) ?? "failed";
}
