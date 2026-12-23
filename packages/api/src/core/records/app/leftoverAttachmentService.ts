import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { recordAttachmentRepository } from "../db";
import { enabledRegistration } from "./recordAttachmentRights";
import type { RecordAttachmentService } from "./recordAttachmentService";

/** How many records one clean-up step loads. */
const BATCH_SIZE = 1_000;

/** Cleans up after records that left without their attachments, such as with a database cascade. */
export interface LeftoverAttachmentService {
  /**
   * Deletes the attachments and bytes of records that no longer exist, such as the expenses that
   * leave with a deleted person. A type nobody registers now, as when its module is off, keeps its
   * own. A type that fails keeps the rest of its own too; the others are still cleaned before it throws.
   */
  deleteLeftovers(ctx: SecurityContext): Promise<void>;
}

export function createLeftoverAttachmentService({
  orm,
  registry,
  transact,
  attachments,
  logger,
}: {
  orm: Orm;
  registry: RecordTypeRegistry;
  transact: Transact;
  attachments: Pick<RecordAttachmentService, "deleteForRecords">;
  logger: Logger;
}): LeftoverAttachmentService {
  const deleteOfType = async (recordType: RecordType) => {
    const registration = enabledRegistration(registry, recordType);
    if (!registration) return;
    // Attachments first: a record they belong to was committed no later than they were.
    const attached = await recordAttachmentRepository(orm).findRecordIds(recordType);
    for (let start = 0; start < attached.length; start += BATCH_SIZE) {
      const batch = attached.slice(start, start + BATCH_SIZE);
      const existing = await registration.loadRecords(batch);
      const gone = batch.filter((id) => !existing.has(id));
      if (gone.length > 0) {
        await transact((tx) => attachments.deleteForRecords(tx, recordType, gone));
      }
    }
  };
  return {
    async deleteLeftovers(ctx) {
      ctx.requireSystem();
      const failures: unknown[] = [];
      for (const recordType of Object.keys(registry) as RecordType[]) {
        try {
          await deleteOfType(recordType);
        } catch (error) {
          logger.warn(
            { err: error, recordType },
            "Leftover attachments of a record type not deleted",
          );
          failures.push(error);
        }
      }
      if (failures.length > 0) {
        throw new AggregateError(failures, "Some record types kept leftover attachments");
      }
    },
  };
}
