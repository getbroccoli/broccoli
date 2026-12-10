import { randomUUID } from "node:crypto";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import {
  AGENT_WRITE_SCOPE,
  PrincipalSecurityContext,
  requireAgentWriteScope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import { satisfies } from "semver";

import type { AgentConnectionService } from "../../../core/agentAccess";
import { managedTicketRepository } from "../../../core/auth";
import type { FileStorageService } from "../../../core/files";
import { WEB_SDK_VERSION } from "../../../core/modulePackageWeb";
import { modulePackageRepository, type StoredModulePackage } from "../db";
import {
  digestOf,
  MAX_PACKAGE_BYTES,
  readUploadTicket,
  refusalPhraseOf,
  signUploadTicket,
  type UploadTicket,
} from "../domain";
import { readPackageManifest } from "./packageManifestReader";

/** Where an agent uploads a package; the router mounts it under `/api`. */
export const MODULE_PACKAGES_PATH = "/api/module-packages";

/** The refusal of a package over `MAX_PACKAGE_BYTES`, before or after its body is read. */
export const PACKAGE_TOO_LARGE = "This package is larger than 16 MiB.";

/** A one-time link for the agent's shell; the command keeps the ticket out of `curl`'s arguments. */
export interface UploadLink {
  uploadUrl: string;
  expiresAt: string;
  command: string;
}

/** A stored package as its uploader sees it. */
export interface UploadedPackage {
  packageId: string;
  module: string;
  version: string;
  digest: string;
}

/**
 * Module packages agents upload to try in their sandbox. Live reads an upload's bytes and manifest
 * in a bounded worker and stores them unchanged; it never runs package code.
 */
export interface ModulePackageService {
  /** A link the calling agent's shell uploads one package to, for ten minutes and once. */
  issueUploadLink(
    ctx: SecurityContext,
    input: { origin: string; clientId: string },
  ): Promise<UploadLink>;
  /** Refuses a caller who may not upload, before any byte of the body is read. */
  authorizeUpload(ctx: SecurityContext): void;
  /** The claims of a ticket live signed that has not expired nor been used; null for any other. */
  readUploadTicket(ticket: string): Promise<UploadTicket | null>;
  /**
   * Checks and stores an upload as the ticket's agent, using the ticket in the same transaction;
   * the bytes already uploaded through this connection return their row, and a version already
   * stored with other contents is refused as `CONFLICT`. Throws `UploadLinkRefused`
   * once the ticket is used or its connection is no longer the agent's.
   */
  storeUpload(
    ctx: SecurityContext,
    input: { ticket: UploadTicket; bytes: Buffer },
  ): Promise<{ uploaded: UploadedPackage; created: boolean }>;
}

/** The ticket was used, or its connection ended; the route answers with one uniform refusal. */
export class UploadLinkRefused extends Error {
  constructor() {
    super("The upload link has expired or was already used.");
    this.name = "UploadLinkRefused";
  }
}

export function createModulePackageService({
  orm,
  transact,
  logger,
  files,
  connections,
  uploadKey,
  clock = () => new Date(),
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  files: Pick<FileStorageService, "storeFile">;
  connections: Pick<AgentConnectionService, "holdConnection">;
  /** Live's encryption key, from which the ticket key is derived. */
  uploadKey: () => Promise<string>;
  /** Now; tests pass their own. */
  clock?: () => Date;
}): ModulePackageService {
  return {
    async issueUploadLink(ctx, { origin, clientId }) {
      const { userId, connectionId } = requireUploadingAgent(ctx);
      const { ticket, expiresAt } = signUploadTicket(
        { userId, connectionId, clientId },
        await uploadKey(),
        clock(),
      );
      const uploadUrl = `${origin}${MODULE_PACKAGES_PATH}`;
      return {
        uploadUrl,
        expiresAt: expiresAt.toISOString(),
        command: uploadCommand(ticket, uploadUrl),
      };
    },

    authorizeUpload: (ctx) => {
      requireUploadingAgent(ctx);
    },

    async readUploadTicket(ticket) {
      const claims = readUploadTicket(ticket, await uploadKey(), clock());
      // So a retry of a used link is refused before its body is read; `storeUpload` consumes it.
      if (!claims || (await managedTicketRepository(orm).isConsumed(claims.jti))) return null;
      return claims;
    },

    async storeUpload(ctx, { ticket, bytes }) {
      const agent = requireUploadingAgent(ctx);
      if (agent.userId !== ticket.userId || agent.connectionId !== ticket.connectionId) {
        throw new UploadLinkRefused();
      }
      const manifest = await readCheckedManifest(bytes);
      const digest = digestOf(bytes);
      const stored = await transact(async (tx) => {
        // Again in the transaction, so an end of the connection during the upload stores nothing.
        const { userId, clientId, connectionId } = ticket;
        const held = await connections.holdConnection(PrincipalSecurityContext.system(), tx, {
          userId,
          clientId,
          connectionId,
        });
        if (!held?.scopes.includes(AGENT_WRITE_SCOPE)) throw new UploadLinkRefused();
        // Expiry again, since reading the body and waiting for the lock take time.
        if (
          ticket.expiresAt <= clock() ||
          !(await managedTicketRepository(tx).consume(ticket.jti, ticket.expiresAt))
        ) {
          throw new UploadLinkRefused();
        }
        const packages = modulePackageRepository(tx);
        const existing = await packages.findOwn(ticket.connectionId, digest);
        if (existing) return { row: existing, created: false };
        if (await packages.findOtherContents(manifest.id, manifest.version, digest)) {
          throw new ApplicationError(
            "CONFLICT",
            `${manifest.id} ${manifest.version} already exists with different contents. Raise the version.`,
          );
        }
        const row: StoredModulePackage = {
          id: randomUUID(),
          module: manifest.id,
          version: manifest.version,
          digest,
          manifest: { sdk: manifest.sdk, webSdk: manifest.webSdk, dependsOn: manifest.dependsOn },
          fileId: await files.storeFile(tx, { content: bytes, mimeType: "application/gzip" }),
          submittedBy: ticket.userId,
          viaAgentConnection: ticket.connectionId,
          submittedAt: clock(),
        };
        await packages.insert(row);
        return { row, created: true };
      });
      const uploaded = uploadedOf(stored.row);
      if (stored.created) {
        logger.info({ packageId: uploaded.packageId, digest }, "Module package stored");
      }
      return { uploaded, created: stored.created };
    },
  };
}

/** The checks of an upload, in order; the agent's user and connection when it may upload. */
function requireUploadingAgent(ctx: SecurityContext): { userId: string; connectionId: string } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (!ctx.user || !ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only an agent can upload a module package.");
  }
  requireAgentWriteScope(ctx);
  return { userId: ctx.user.userId, connectionId: ctx.agentConnection.id };
}

/** The package's manifest once its archive reads within bounds and this Broccoli runs its SDKs. */
async function readCheckedManifest(bytes: Buffer) {
  if (bytes.length > MAX_PACKAGE_BYTES) {
    throw new ApplicationError("INVALID_INPUT", PACKAGE_TOO_LARGE);
  }
  const reading = await readPackageManifest(bytes);
  if ("refusal" in reading) {
    throw new ApplicationError(
      "INVALID_INPUT",
      `This package isn't a valid module package: ${refusalPhraseOf(reading.refusal)}.`,
    );
  }
  const { manifest } = reading;
  if (!satisfies(SDK_VERSION, manifest.sdk)) {
    throw new ApplicationError(
      "INVALID_INPUT",
      `This package needs SDK ${manifest.sdk}, but Broccoli runs ${SDK_VERSION}.`,
    );
  }
  if (!satisfies(WEB_SDK_VERSION, manifest.webSdk)) {
    throw new ApplicationError(
      "INVALID_INPUT",
      `This package needs web SDK ${manifest.webSdk}, but Broccoli runs ${WEB_SDK_VERSION}.`,
    );
  }
  return manifest;
}

function uploadCommand(ticket: string, uploadUrl: string): string {
  return [
    `printf 'Authorization: Bearer %s\\n' '${ticket}'`,
    `curl -sS --fail-with-body -H @- -H 'content-type: application/gzip' --data-binary @dist/broccoli-module.tgz ${uploadUrl}`,
  ].join(" | ");
}

function uploadedOf(row: StoredModulePackage): UploadedPackage {
  return { packageId: row.id, module: row.module, version: row.version, digest: row.digest };
}
