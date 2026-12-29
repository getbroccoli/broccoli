import express from "express";
import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { databaseFailureOf } from "../../../core/db";
import {
  fileRequestRefusals,
  noStore,
  opensInline,
  queryTextOf,
  readUploadedFileBody,
  refuseOversizedBody,
  sendDownload,
  uploadedFileBodyErrors,
  uploadRateLimit,
} from "../../../core/files";
import { asBrowserUser, type SecurityResolver } from "../../../core/security";
import type { DocumentService } from "../app";
import {
  type Document,
  type EmployeeDocumentVisibility,
  isEmployeeDocumentVisibility,
} from "../domain";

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
  invalid_folder: [400, "Choose a folder in this category."],
  invalid_visibility: [400, "Choose who can see this file."],
  name_required: [400, "Enter a name."],
  name_too_long: [400, "Use 255 characters or fewer."],
} as const satisfies Record<string, readonly [number, string]>;

const refusals = fileRequestRefusals({
  answers: REFUSALS,
  logMessage: "Document refused",
  namesField: true,
});

/** An upload's query, all of it checked before the body is read. */
interface UploadQuery {
  /** Null for a company upload. */
  employeeId: string | null;
  category: string;
  fileName: string;
  name?: string;
  /** A folder of the category; absent at its top level. */
  folderId?: string;
  /** Who sees an employee's file; absent, it starts with what its category says. */
  visibility?: EmployeeDocumentVisibility;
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
      refusals.errorHandler(logger, unexpectedDocumentError(logger)),
    )
    .get(
      "/documents/:documentId",
      noStore,
      asBrowserUser(resolveSecurity),
      downloadDocument(documents),
      refusals.errorHandler(logger, unexpectedDocumentError(logger)),
    );
}

/** The employee, category, file name and folder from the query, refused as a whole when one is missing. */
const parseUploadQuery: express.RequestHandler = (request, response, next) => {
  const employeeId = queryTextOf(request.query.employeeId);
  const category = queryTextOf(request.query.category);
  const fileName = queryTextOf(request.query.fileName);
  if ((employeeId !== undefined && !parseUuid(employeeId)) || !category || !fileName) {
    throw invalidInput([{ field: "query", code: "invalid_query" }]);
  }
  const name = queryTextOf(request.query.name);
  const folderId = queryTextOf(request.query.folderId);
  const visibility = queryTextOf(request.query.visibility);
  if (visibility !== undefined && !isEmployeeDocumentVisibility(visibility)) {
    throw invalidInput([{ field: "visibility", code: "invalid_visibility" }]);
  }
  const upload: UploadQuery = {
    employeeId: employeeId ?? null,
    category,
    fileName,
    ...(name !== undefined && { name }),
    ...(folderId !== undefined && { folderId }),
    ...(visibility !== undefined && { visibility }),
  };
  Object.assign(response.locals as UploadLocals, { upload });
  next();
};

/** The employee, category, folder and caller's create right there, before the first body byte. */
function authorizeUpload(documents: DocumentService): express.RequestHandler {
  return async (_request, response, next) => {
    const { ctx, upload } = response.locals as UploadLocals;
    await documents.authorizeAdd(ctx, upload);
    next();
  };
}

/** Reads the body only after the checks, then stores the file, its row and its history line. */
function storeUpload(documents: DocumentService): express.RequestHandler {
  return async (request, response) => {
    const { ctx, upload } = response.locals as UploadLocals;
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const document = await documents.add(ctx, { ...upload, bytes });
    response.status(201).json({ document: documentAnswerOf(document) });
  };
}

/** The document for a caller who may read it; unknown, malformed and hidden all answer 404 alike. */
function downloadDocument(documents: DocumentService): express.RequestHandler {
  return async (request, response) => {
    const { ctx } = response.locals as Pick<UploadLocals, "ctx">;
    const documentId = request.params.documentId;
    const file =
      typeof documentId === "string" ? await documents.readDownload(ctx, documentId) : null;
    if (!file) {
      answerNotFound(response);
      return;
    }
    sendDownload(file, response, { inline: opensInline(file.mimeType) });
  };
}

/** Answers a download the service refused; it logged why, with the document's id. */
function answerNotFound(response: express.Response): void {
  const [status, sentence] = REFUSALS.not_found;
  response.status(status).json({ error: sentence, code: "not_found" });
}

/**
 * Answers an unexpected failure with 500, logging only the ids and the database's code and
 * constraint: the failure may carry a document's name or its bytes.
 */
function unexpectedDocumentError(logger: Logger): express.ErrorRequestHandler {
  return (error, request, response) => {
    const { employeeId } = (response.locals as Partial<UploadLocals>).upload ?? {};
    const documentId = request.params.documentId;
    logger.error(
      { documentId, employeeId, ...databaseFailureOf(error) },
      "Document request failed",
    );
    response.sendStatus(500);
  };
}

/** The upload answer: the fields the panel shows, its `addedAt` as JSON's ISO string. */
export function documentAnswerOf(document: Document) {
  const { id, employeeId, category, folderId, name, sizeBytes, mimeType, addedAt } = document;
  return { id, employeeId, category, folderId, name, sizeBytes, mimeType, addedAt };
}
