import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordType, RecordTypeRegistry, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { AppPageService } from "../core/appPages";
import type { ReadTaskApprovalRecords } from "../core/processes";
import { createRecordHistoryReaderService, registrationOf } from "../core/records";

/**
 * What a task's approval shows of its record, as the current reader may see it: the description
 * core writes for them, the record's read-only attachments and a link to its own page. A record
 * they may not read or that is gone reads as nothing.
 */
export function createTaskApprovalRecords({
  orm,
  registry,
  records,
  pages,
  logger,
}: {
  orm: Orm;
  registry: RecordTypeRegistry;
  records: Pick<Records, "describe">;
  pages: Pick<AppPageService, "openRecordPage">;
  logger: Logger;
}): ReadTaskApprovalRecords {
  const reader = createRecordHistoryReaderService(orm, registry);
  return async (ctx, recordType, ids) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) return new Map();
    const found = await readableRecordIds(ctx, reader, recordType, ids, logger);
    if (found.length === 0) return new Map();
    const [descriptions, links] = await Promise.all([
      records.describe(ctx, recordType, found),
      pages.openRecordPage(
        ctx,
        recordType,
        found.map((id) => ({ id })),
      ),
    ]);
    const withAttachments = registration.attachments === true;
    return new Map(
      found.map((recordId) => [
        recordId,
        {
          recordType,
          recordId,
          descriptionMarkdown: descriptions.get(recordId) ?? null,
          attachments: withAttachments ? { recordType, recordId, canChange: false as const } : null,
          openPage: links.get(recordId) ?? null,
        },
      ]),
    );
  };
}

/** The ids among these whose records exist and `ctx` may read, in their order. */
async function readableRecordIds(
  ctx: SecurityContext,
  reader: Pick<ReturnType<typeof createRecordHistoryReaderService>, "readRecords">,
  recordType: RecordType,
  ids: readonly string[],
  logger: Logger,
): Promise<string[]> {
  try {
    return [...(await reader.readRecords(ctx, recordType, ids)).keys()];
  } catch (error) {
    // No read grant on the type is a reader who sees no record, not a task that failed.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") {
      logger.info({ recordType, ids: ids.length }, "Approval subject kept from a reader");
      return [];
    }
    throw error;
  }
}
