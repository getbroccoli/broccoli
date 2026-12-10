import express from "express";
import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { requireSignedIn, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  noStore,
  readUploadedFileBody,
  refuseOversizedBody,
  sendDownload,
  uploadedFileBodyErrors,
  uploadRateLimit,
} from "../../../core/files";
import { asBrowserUser, type SecurityResolver } from "../../../core/security";
import type { DocumentService } from "../app";
import { opensInline, type Document } from "../domain";

/** How a refused upload or download answers: its status and its sentence. */
const REFUSALS = {
  unauthenticated: [401, "Sign in to continue."],
  forbidden: [403, "You cannot change this employee's documents."],
  not_found: [404, "Document not found."],
  invalid_query: [400, "The upload address is incomplete."],
  unsupported_file: [400, "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file."],
  file_content_mismatch: [400, "The file content does not match its type."],
  empty_file: [400, "This file is empty."],
  invalid_name: [400, "Choose a file with a name."],
  unknown_category: [400, "Choose a category."],
  name_required: [400, "Enter a name."],
  name_too_long: [400, "Use 255 characters or fewer."],
} as const satisfies Record<string, readonly [number, string]>;

type RefusalReason = keyof typeof REFUSALS;

/** Why each application failure the routes meet answers with a route refusal. */
const APPLICATION_REFUSALS = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "not_found",
} as const;

/** An upload's query, all of it checked before the body is read. */
interface UploadQuery {
  employeeId: string;
  category: string;
  fileName: string;
  name?: string;
}

interface UploadLocals {
  ctx: SecurityContext;
  upload: UploadQuery;
}

/**
 * The document routes under `/api`: a signed-in person uploads a file for an employee they may
 * change, and opens or downloads a document they may read. Every answer is never cached.
 */
export function documentsRouter(
  documents: DocumentService,
  resolveSecurity: SecurityResolver,
  logger: Logger,
): express.Router {
  return express
    .Router()
    .post(
      "/documents",
      noStore,
      asBrowserUser(resolveSecurity),
      parseUploadQuery,
      uploadRateLimit(logger),
      authorizeUpload(documents),
      refuseOversizedBody(logger),
      readUploadedFileBody,
      storeUpload(documents),
      uploadedFileBodyErrors(logger),
      documentErrorHandler(logger),
    )
    .get(
      "/documents/:documentId",
      noStore,
      downloadDocument(documents, resolveSecurity, logger),
      documentErrorHandler(logger),
    );
}

/** The employee, category and file name from the query, refused as a whole when one is missing. */
const parseUploadQuery: express.RequestHandler = (request, response, next) => {
  const employeeId = textOf(request.query.employeeId);
  const category = textOf(request.query.category);
  const fileName = textOf(request.query.fileName);
  if (!employeeId || !parseUuid(employeeId) || !category || !fileName) {
    throw invalidInput([{ field: "query", code: "invalid_query" }]);
  }
  const name = textOf(request.query.name);
  const upload: UploadQuery = {
    employeeId,
    category,
    fileName,
    ...(name !== undefined && { name }),
  };
  Object.assign(response.locals as UploadLocals, { upload });
  next();
};

/** The employee, category and caller's create right there, before the first body byte. */
function authorizeUpload(documents: DocumentService): express.RequestHandler {
  return async (_request, response, next) => {
    const { ctx, upload } = response.locals as UploadLocals;
    await documents.authorizeAdd(ctx, upload.employeeId, upload.category);
    next();
  };
}

/** Reads the body only after the checks, then stores the file, its row and its history line. */
function storeUpload(documents: DocumentService): express.RequestHandler {
  return async (request, response) => {
    const { ctx, upload } = response.locals as UploadLocals;
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const document = await documents.add(ctx, { ...upload, bytes });
    response.status(201).json({ document: answerOf(document) });
  };
}

/** The document for a caller who may read it; unknown, malformed and hidden all answer 404 alike. */
function downloadDocument(
  documents: DocumentService,
  resolveSecurity: SecurityResolver,
  logger: Logger,
): express.RequestHandler {
  return async (request, response) => {
    const { security } = await resolveSecurity(request.headers);
    const ctx = requireSignedIn(security);
    const documentId = request.params.documentId;
    const file =
      typeof documentId === "string" ? await documents.readDownload(ctx, documentId) : null;
    if (!file) {
      refuse(response, logger, "not_found");
      return;
    }
    const inline = opensInline(file.mimeType);
    logger.info({ documentId, inline }, "Document downloaded");
    sendDownload(file, response, { inline });
  };
}

/** Answers the routes' own refusals; anything unexpected passes on to the server's handler. */
function documentErrorHandler(logger: Logger): express.ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const refusal = refusalOf(error);
    if (!refusal) {
      next(error);
      return;
    }
    refuse(response, logger, refusal.reason, refusal.field);
  };
}

/** The route's refusal a failure maps to, or null for one it does not answer. */
function refusalOf(error: unknown): { reason: RefusalReason; field?: string } | null {
  if (!(error instanceof ApplicationError)) return null;
  if (error.code === "INVALID_INPUT") {
    const fieldError = error.fieldErrors[0];
    if (!fieldError || !isRefusalReason(fieldError.code)) return null;
    return { reason: fieldError.code, field: fieldError.field };
  }
  if (error.code in APPLICATION_REFUSALS) {
    return { reason: APPLICATION_REFUSALS[error.code as keyof typeof APPLICATION_REFUSALS] };
  }
  return null;
}

function isRefusalReason(code: string): code is RefusalReason {
  return code in REFUSALS;
}

/** Answers `{ error, code }`, with the refused field when one input field was, and logs the refusal. */
function refuse(
  response: express.Response,
  logger: Logger,
  reason: RefusalReason,
  field?: string,
): void {
  const [status, sentence] = REFUSALS[reason];
  logger.warn({ reason, ...(field !== undefined && { field }) }, "Document refused");
  response
    .status(status)
    .json({ error: sentence, code: reason, ...(field !== undefined && { field }) });
}

/** The upload answer: the fields the panel shows, its `addedAt` as JSON's ISO string. */
function answerOf({ id, employeeId, category, name, sizeBytes, mimeType, addedAt }: Document) {
  return { id, employeeId, category, name, sizeBytes, mimeType, addedAt };
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
