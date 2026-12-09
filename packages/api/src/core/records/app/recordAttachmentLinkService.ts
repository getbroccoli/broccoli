import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type {
  RecordAttachment,
  RecordAttachmentUploadLink,
  RecordAttachmentUploadLinkInput,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import {
  AGENT_WRITE_SCOPE,
  PrincipalSecurityContext,
  requireAgentWriteScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import type { AgentConnectionService } from "../../agentAccess";
import { managedTicketRepository } from "../../auth";
import type { FileStorageService } from "../../files";
import { parseUploadedFileName } from "../../files";
import {
  readAttachmentTicket,
  RECORD_ATTACHMENT_LINK_PATH,
  signAttachmentTicket,
  type AttachmentTicket,
} from "../domain";
import {
  canChange,
  canRead,
  CHANGE_REFUSAL,
  existingRecord,
  RECORD_NOT_FOUND,
  refuse,
  writableType,
  type AttachmentLookup,
} from "./recordAttachmentRights";
import { attachmentForLog, checkedOrRefused, storeAttachment } from "./recordAttachmentStore";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";

const UPLOAD_LINK_REFUSED = "This upload link has expired or was already used.";

/** The one-time link was used, its connection ended, or it expired before the upload committed. */
export class AttachmentLinkRefused extends Error {
  readonly code = "LINK_REFUSED";

  constructor() {
    super(UPLOAD_LINK_REFUSED);
    this.name = "AttachmentLinkRefused";
  }
}

/** The upload link's part of record attachments: issuing it, reading it and adding through it. */
export interface RecordAttachmentLinkService {
  /** A ten-minute, one-time link the calling agent's shell uploads one file to one record with. */
  attachmentUploadLink(
    ctx: SecurityContext,
    input: RecordAttachmentUploadLinkInput,
  ): Promise<RecordAttachmentUploadLink>;
  /** The claims of a ticket that is signed, unexpired and unused; null for any other. */
  readUploadTicket(raw: string): Promise<AttachmentTicket | null>;
  /**
   * Checks a link before its body is read: the signed record still exists and the caller may
   * change it; NOT_FOUND otherwise, so a lost read hides the record.
   */
  authorizeUpload(ctx: SecurityContext, ticket: AttachmentTicket): Promise<void>;
  /**
   * Adds the signed file to the signed record as the ticket's agent, using the ticket in the same
   * transaction; throws `AttachmentLinkRefused` once it is used, expired or its connection ended.
   */
  addByLink(
    ctx: SecurityContext,
    input: { ticket: AttachmentTicket; bytes: Buffer },
  ): Promise<RecordAttachment>;
}

/** What issuing and using an upload link need. */
export interface RecordAttachmentLinkDependencies {
  orm: Orm;
  registry: RecordTypeRegistry;
  transact: Transact;
  logger: Logger;
  files: Pick<FileStorageService, "storeFile">;
  connections: Pick<AgentConnectionService, "holdConnection" | "readConnectionOfCall">;
  /** Live's encryption key, from which the upload ticket key is derived. */
  uploadKey: () => Promise<string>;
  /** Now; tests pass their own. */
  clock?: () => Date;
}

export function createRecordAttachmentLinkService({
  orm,
  registry,
  transact,
  logger,
  files,
  connections,
  uploadKey,
  clock = () => new Date(),
}: RecordAttachmentLinkDependencies): RecordAttachmentLinkService {
  const reader = createRecordHistoryReaderService(orm, registry);
  const history = createRecordHistoryService();
  return {
    attachmentUploadLink: async (ctx, input) => {
      const agent = requireAgent(ctx);
      const connection = await connections.readConnectionOfCall(ctx);
      if (!connection || connection.id !== agent.connectionId) {
        throw new ApplicationError(
          "FORBIDDEN",
          "Only a connected agent can request an upload link.",
        );
      }
      const registration = writableType(registry, input.recordType, logger);
      const recordId = await existingRecord(registration, input.recordType, input.recordId, logger);
      await requireReadable(ctx, reader, input.recordType, recordId, logger);
      if (!(await canChange(ctx, reader, input.recordType, recordId))) {
        throw refuse(logger, "FORBIDDEN", CHANGE_REFUSAL, {
          recordType: input.recordType,
          recordId,
        });
      }
      const { name } = parsedName(input.fileName, logger);
      const { ticket, expiresAt } = signAttachmentTicket(
        {
          userId: agent.userId,
          connectionId: connection.id,
          clientId: connection.clientId,
          recordType: input.recordType,
          recordId,
          fileName: name,
        },
        await uploadKey(),
        clock(),
      );
      const uploadUrl = `${input.origin}${RECORD_ATTACHMENT_LINK_PATH}`;
      logger.info({ recordType: input.recordType, recordId }, "Record upload link issued");
      return {
        uploadUrl,
        expiresAt: expiresAt.toISOString(),
        command: uploadCommand(ticket, uploadUrl, name),
      };
    },

    readUploadTicket: async (raw) => {
      const claims = readAttachmentTicket(raw, await uploadKey(), clock());
      // So a retry of a used link is refused before its body is read; `addByLink` consumes it.
      if (!claims || (await managedTicketRepository(orm).isConsumed(claims.jti))) return null;
      return claims;
    },

    authorizeUpload: async (ctx, ticket) => {
      await linkTarget(ctx, ticket, { registry, reader, logger });
    },

    addByLink: async (ctx, { ticket, bytes }) => {
      const agent = requireAgent(ctx);
      if (agent.userId !== ticket.userId || agent.connectionId !== ticket.connectionId) {
        throw refuseLink(logger, ticket);
      }
      const { recordType, recordId } = await linkTarget(ctx, ticket, { registry, reader, logger });
      const uploaded = checkedOrRefused(ticket.fileName, bytes, logger);
      const added = await transact(async (tx) => {
        const held = await connections.holdConnection(PrincipalSecurityContext.system(), tx, {
          userId: ticket.userId,
          clientId: ticket.clientId,
          connectionId: ticket.connectionId,
        });
        if (!held?.scopes.includes(AGENT_WRITE_SCOPE)) throw refuseLink(logger, ticket);
        // Again in the transaction, since reading the body and waiting for the lock take time.
        if (
          ticket.expiresAt <= clock() ||
          !(await managedTicketRepository(tx).consume(ticket.jti, ticket.expiresAt))
        ) {
          throw refuseLink(logger, ticket);
        }
        return storeAttachment({
          ctx,
          tx,
          recordType,
          recordId,
          bytes,
          uploaded,
          files,
          history,
          clock,
        });
      });
      logger.info(attachmentForLog(added), "Record attachment added by upload link");
      return added;
    },
  };
}

/** The caller as the agent connection its ticket is bound to; a browser holds no connection. */
function requireAgent(ctx: SecurityContext): { userId: string; connectionId: string } {
  if (!ctx.user || !ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only a connected agent can request an upload link.");
  }
  requireAgentWriteScope(ctx);
  return { userId: ctx.user.userId, connectionId: ctx.agentConnection.id };
}

/** The ticket's record, existing and changeable by the caller; NOT_FOUND otherwise names nothing. */
async function linkTarget(
  ctx: SecurityContext,
  ticket: AttachmentTicket,
  { registry, reader, logger }: Pick<AttachmentLookup, "registry" | "reader" | "logger">,
): Promise<{ recordType: RecordType; recordId: string }> {
  const registration = writableType(registry, ticket.recordType, logger);
  const recordId = await existingRecord(registration, ticket.recordType, ticket.recordId, logger);
  await requireReadable(ctx, reader, ticket.recordType, recordId, logger);
  if (!(await canChange(ctx, reader, ticket.recordType, recordId))) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType: ticket.recordType });
  }
  return { recordType: ticket.recordType, recordId };
}

/**
 * Refuses a caller who may not read the record with NOT_FOUND, before any change check, so a lost
 * read hides the record as the browser add does.
 */
async function requireReadable(
  ctx: SecurityContext,
  reader: AttachmentLookup["reader"],
  recordType: RecordType,
  recordId: string,
  logger: Logger,
): Promise<void> {
  if (!(await canRead(ctx, reader, recordType, recordId))) {
    throw refuse(logger, "NOT_FOUND", RECORD_NOT_FOUND, { recordType });
  }
}

/** The uniform refusal of a used, expired or ended link, logged without the ticket or file name. */
function refuseLink(logger: Logger, ticket: AttachmentTicket): AttachmentLinkRefused {
  logger.warn(
    { reason: "LINK_REFUSED", recordType: ticket.recordType, recordId: ticket.recordId },
    "Record attachment refused",
  );
  return new AttachmentLinkRefused();
}

/** The upload's owned name, or its refusal; an invalid file logs no name (RULE31). */
function parsedName(name: string, logger: Logger) {
  try {
    return parseUploadedFileName(name);
  } catch (error) {
    logger.warn({ reason: "INVALID_INPUT", field: "file" }, "Record attachment refused");
    throw error;
  }
}

/** The shell command that uploads `fileName` with the ticket; the ticket stays out of `curl`'s arguments. */
function uploadCommand(ticket: string, uploadUrl: string, fileName: string): string {
  return [
    `printf 'Authorization: Bearer %s\\n' '${ticket}'`,
    `curl -sS --fail-with-body -H @- --data-binary @${shellQuote(fileName)} ${shellQuote(uploadUrl)}`,
  ].join(" | ");
}

/** Quotes one argument for a POSIX shell, so a name with spaces or quotes stays one name. */
function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}
