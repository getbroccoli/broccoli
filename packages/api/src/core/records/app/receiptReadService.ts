import { invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { Files, ReceiptReadInput, ReceiptReadResult } from "@getbroccoli/sdk/files";
import type { JobHandlers, JobQueue } from "@getbroccoli/sdk/jobs";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import type { FileStorageService } from "../../files";
import type { AiSettingsService } from "../../instance";
import { recordAttachmentRepository } from "../db";
import { parseReceiptReadRequest } from "../domain";

/** What a queued receipt read carries: the attachment and the category names to offer the model. */
export interface ReceiptReadJob {
  attachmentId: string;
  categoryNames: string[];
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "files.readReceipt": ReceiptReadJob;
  }
}

/** Queues receipt reads and runs the job that publishes each reading. */
export interface ReceiptReadService extends Files {
  jobs: JobHandlers;
}

/** What the receipt read service needs. */
export interface ReceiptReadDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  jobs: JobQueue;
  files: Pick<FileStorageService, "readFile">;
  aiSettings: Pick<AiSettingsService, "readReceiptReading" | "receiptReader">;
}

/** What outcome a finished job logs: the result, or why it stopped before one. */
type ReceiptReadOutcome = "read" | "unavailable" | "refused" | "unreachable" | "stale";

type ReceiptReadSource =
  { kind: "stale" } | { kind: "unavailable" } | { kind: "file"; bytes: Buffer };

export function createReceiptReadService({
  orm,
  transact,
  logger,
  jobs,
  files,
  aiSettings,
}: ReceiptReadDependencies): ReceiptReadService {
  const system = PrincipalSecurityContext.system();
  return {
    readReceipt: async (tx: Tx, input: ReceiptReadInput) => {
      const { attachmentId, categoryNames } = parseReceiptReadRequest(input);
      const attachment = await recordAttachmentRepository(tx).findById(attachmentId);
      if (!attachment) {
        throw invalidInput([{ field: "attachmentId", code: "not_found" }]);
      }
      const settings = await aiSettings.readReceiptReading(system, tx);
      if (!settings.allowed || !settings.available) {
        return false;
      }
      await jobs.send(tx, "files.readReceipt", { attachmentId: attachment.id, categoryNames });
      return true;
    },

    receiptReadingAvailable: async (ctx: SecurityContext) => {
      void ctx;
      const settings = await aiSettings.readReceiptReading(system, orm);
      return settings.allowed && settings.available;
    },

    jobs: {
      "files.readReceipt": {
        run: async (payload) => {
          const startedAt = Date.now();
          const log = (outcome: ReceiptReadOutcome) =>
            logger.info(
              { attachmentId: payload.attachmentId, outcome, durationMs: Date.now() - startedAt },
              "Receipt read finished",
            );
          const source = await readReceiptSource({
            transact,
            system,
            attachmentId: payload.attachmentId,
            aiSettings,
            files,
          });
          if (source.kind === "stale") {
            log("stale");
            return;
          }
          if (source.kind === "unavailable") {
            log("unavailable");
            return;
          }
          const result = await aiSettings.receiptReader.readReceipt({
            bytes: source.bytes,
            categoryNames: payload.categoryNames,
          });
          await publishReceiptRead(transact, payload.attachmentId, result);
          log(result.status === "read" ? "read" : result.reason);
        },
        onFailed: (payload) => {
          logger.error(
            { attachmentId: payload.attachmentId, outcome: "failed", durationMs: 0 },
            "Receipt read job failed",
          );
          return Promise.resolve();
        },
      },
    },
  };
}

/** Re-checks consent and availability, then reads the attachment and its bytes in the caller's transaction. */
async function readReceiptSource({
  transact,
  system,
  attachmentId,
  aiSettings,
  files,
}: {
  transact: Transact;
  system: SecurityContext;
  attachmentId: string;
  aiSettings: ReceiptReadDependencies["aiSettings"];
  files: ReceiptReadDependencies["files"];
}): Promise<ReceiptReadSource> {
  return transact(async (tx) => {
    const settings = await aiSettings.readReceiptReading(system, tx);
    if (!settings.allowed || !settings.available) {
      tx.publish("files.receipt_read", { attachmentId, status: "failed", reason: "unavailable" });
      return { kind: "unavailable" };
    }
    const attachment = await recordAttachmentRepository(tx).findById(attachmentId);
    const file = attachment ? await files.readFile(tx, attachment.fileId) : null;
    return file ? { kind: "file", bytes: file.content } : { kind: "stale" };
  });
}

/** Publishes the job's one event in its finishing transaction, after any external call. */
function publishReceiptRead(
  transact: Transact,
  attachmentId: string,
  result: ReceiptReadResult,
): Promise<void> {
  return transact((tx) => {
    tx.publish("files.receipt_read", { attachmentId, ...result });
    return Promise.resolve();
  });
}
