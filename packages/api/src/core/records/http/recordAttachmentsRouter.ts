import express from "express";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { RecordAttachment, RecordType } from "@getbroccoli/sdk/records";

import type { AgentSecurityResolver } from "../../agentAccess";
import {
  noStore,
  parseUploadedFileName,
  readUploadedFileBody,
  refuseOversizedBody,
  sendDownload,
  uploadedFileBodyErrors,
  uploadRateLimit,
} from "../../files";
import { asBrowserUser, type SecurityResolver } from "../../security";
import { AttachmentLinkRefused, type RecordAttachmentService } from "../app";
import type { AttachmentTicket } from "../domain";

/** The route paths under the `/api` the server mounts this router at. */
const ROUTE = "/record-attachments";
const BY_LINK_ROUTE = `${ROUTE}/by-link`;

/** How a refused upload answers: its status and its sentence. */
const REFUSALS = {
  unsupported_file: [400, "This file type is not accepted."],
  file_content_mismatch: [400, "The file content does not match its type."],
  empty_file: [400, "This file is empty."],
  invalid_name: [400, "Choose a file with a name."],
  forbidden: [403, "You cannot change attachments on this record."],
  not_found: [404, "Record not found."],
  unauthenticated: [401, "Sign in to continue."],
  LINK_REFUSED: [401, "This upload link has expired or was already used."],
} as const satisfies Record<string, readonly [number, string]>;

type RefusalReason = keyof typeof REFUSALS;

/** Why each application failure the uploads meet answers with a route refusal. */
const HTTP_REFUSALS = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "not_found",
} as const;

/** A raw upload's query, with the name sanitised and its extension checked before the body. */
interface UploadQuery {
  recordType: RecordType;
  recordId: string;
  name: string;
}

interface BrowserUploadLocals {
  ctx: SecurityContext;
  upload: UploadQuery;
}

interface LinkUploadLocals {
  ctx: SecurityContext;
  ticket: AttachmentTicket;
}

/**
 * The attachment routes under `/api`: a person's browser uploads and downloads, and an agent's
 * shell uploads with its one-time link. Every answer, upload or refusal, is never cached.
 */
export function recordAttachmentsRouter(
  attachments: RecordAttachmentService,
  resolveSecurity: SecurityResolver,
  resolveAgentSecurity: AgentSecurityResolver,
  logger: Logger,
): express.Router {
  return express
    .Router()
    .post(
      ROUTE,
      noStore,
      asBrowserUser(resolveSecurity),
      parseUploadQuery,
      uploadRateLimit(logger),
      authorizeBrowserUpload(attachments),
      refuseOversizedBody(logger),
      readUploadedFileBody,
      storeBrowserUpload(attachments),
      uploadedFileBodyErrors(logger),
      attachmentErrorHandler(logger),
    )
    .post(
      BY_LINK_ROUTE,
      noStore,
      asTicketAgent(attachments, resolveAgentSecurity, logger),
      uploadRateLimit(logger),
      refuseOversizedBody(logger),
      readUploadedFileBody,
      storeLinkUpload(attachments),
      uploadedFileBodyErrors(logger),
      attachmentErrorHandler(logger),
    )
    .get(
      `${ROUTE}/:attachmentId`,
      noStore,
      downloadAttachment(attachments, resolveSecurity, logger),
    );
}

/** The upload's record, and its file's sanitised name and extension, all from the query. */
const parseUploadQuery: express.RequestHandler = (request, response, next) => {
  const recordType = textOf(request.query.recordType);
  const recordId = textOf(request.query.recordId);
  if (!recordType || !recordId) {
    throw new ApplicationError("NOT_FOUND", "Record not found.");
  }
  const { name } = parseUploadedFileName(request.query.name);
  const upload: UploadQuery = { recordType: recordType as RecordType, recordId, name };
  Object.assign(response.locals as BrowserUploadLocals, { upload });
  next();
};

/** The record and the caller's update right, after the rate-limit token and before the first body byte. */
function authorizeBrowserUpload(attachments: RecordAttachmentService): express.RequestHandler {
  return async (_request, response, next) => {
    const { ctx, upload } = response.locals as BrowserUploadLocals;
    await attachments.authorizeAdd(ctx, upload.recordType, upload.recordId);
    next();
  };
}

/** Reads the body only after the checks, then stores the file, its row and its history line. */
function storeBrowserUpload(attachments: RecordAttachmentService): express.RequestHandler {
  return async (request, response) => {
    const { ctx, upload } = response.locals as BrowserUploadLocals;
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const attachment = await attachments.add(ctx, { ...upload, bytes });
    response.status(201).json({ attachment: answerOf(attachment) });
  };
}

/** The one-time link as the agent its ticket names, while that is still the person's connection. */
function asTicketAgent(
  attachments: RecordAttachmentService,
  resolveAgentSecurity: AgentSecurityResolver,
  logger: Logger,
): express.RequestHandler {
  return async (request, response, next) => {
    const header = request.headers.authorization ?? "";
    const ticket =
      header.startsWith("Bearer ") && header.length > "Bearer ".length
        ? await attachments.readUploadTicket(header.slice("Bearer ".length))
        : null;
    const agent = ticket && (await resolveAgentSecurity.ofConnection(ticket));
    if (!ticket || !agent || "refusal" in agent) {
      refuse(response, logger, "LINK_REFUSED");
      return;
    }
    await attachments.authorizeUpload(agent.security, ticket);
    Object.assign(response.locals as LinkUploadLocals, { ctx: agent.security, ticket });
    next();
  };
}

/** Stores the linked upload once, consuming its ticket in the same transaction. */
function storeLinkUpload(attachments: RecordAttachmentService): express.RequestHandler {
  return async (request, response) => {
    const { ctx, ticket } = response.locals as LinkUploadLocals;
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const attachment = await attachments.addByLink(ctx, { ticket, bytes });
    response.status(201).json({ attachment: answerOf(attachment) });
  };
}

/** Downloads one attachment for a caller who may read its record; unknown and hidden look the same. */
function downloadAttachment(
  attachments: RecordAttachmentService,
  resolveSecurity: SecurityResolver,
  logger: Logger,
): express.RequestHandler {
  return async (request, response) => {
    const { security } = await resolveSecurity(request.headers);
    const attachmentId = request.params.attachmentId;
    const file =
      security && typeof attachmentId === "string"
        ? await attachments.readDownload(security, attachmentId)
        : null;
    if (!file) {
      refuse(response, logger, "not_found", "Attachment not found.");
      return;
    }
    sendDownload(file, response);
  };
}

/** Answers the route's own refusals; anything unexpected passes on to the server's handler. */
function attachmentErrorHandler(logger: Logger): express.ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const reason = refusalReasonOf(error);
    if (reason) {
      refuse(response, logger, reason);
      return;
    }
    next(error);
  };
}

/** The route's refusal a failure maps to, or null for one it does not answer. */
function refusalReasonOf(error: unknown): RefusalReason | null {
  if (error instanceof AttachmentLinkRefused) return "LINK_REFUSED";
  if (!(error instanceof ApplicationError)) return null;
  if (error.code === "INVALID_INPUT") {
    const code = error.fieldErrors[0]?.code;
    return code && code in REFUSALS ? (code as RefusalReason) : null;
  }
  return HTTP_REFUSALS[error.code as keyof typeof HTTP_REFUSALS] ?? null;
}

/** Answers `{ error, code }` with the reason's status, and logs the reason alone. */
function refuse(
  response: express.Response,
  logger: Logger,
  reason: RefusalReason,
  message?: string,
): void {
  const [status, sentence] = REFUSALS[reason];
  logger.warn({ reason }, "Record attachment upload refused");
  response.status(status).json({ error: message ?? sentence, code: reason });
}

/** The upload answer: the fields a browser shows, its `addedAt` as JSON's ISO string. */
function answerOf({ id, name, sizeBytes, mimeType, url, addedAt }: RecordAttachment) {
  return { id, name, sizeBytes, mimeType, url, addedAt };
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
