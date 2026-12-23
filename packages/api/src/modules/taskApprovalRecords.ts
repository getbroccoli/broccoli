import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type {
  ApprovalDetail,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
  Records,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { AppPageService } from "../core/appPages";
import type {
  ReadApprovalItemIds,
  ReadTaskApprovalRecords,
  TaskApprovalRecordView,
} from "../core/processes";
import { createRecordHistoryReaderService, describeDetails, registrationOf } from "../core/records";
import type { createApprovalReadOrm } from "./approvalReadOrm";

type TaskApprovalRecordsDependencies = {
  orm: Orm;
  readIn: ReturnType<typeof createApprovalReadOrm>["readIn"];
  registry: RecordTypeRegistry;
  records: Pick<Records, "describe" | "securityForWrite">;
  pages: Pick<AppPageService, "openRecordPage">;
  logger: Logger;
};

/**
 * What a task's approval shows of its record, as the current reader may see it: the description
 * core writes for them, the record's read-only attachments and a link to its own page. A record
 * they may not read or that is gone reads as nothing.
 */
export function createTaskApprovalRecords({
  orm,
  readIn,
  registry,
  records,
  pages,
  logger,
}: TaskApprovalRecordsDependencies): {
  readRecords: ReadTaskApprovalRecords;
  readItemIds: ReadApprovalItemIds;
} {
  const reader = createRecordHistoryReaderService(orm, registry);
  const readRecords: ReadTaskApprovalRecords = async (
    ctx,
    recordType,
    ids,
    view = "WHOLE_SUBJECT",
  ) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) return new Map();
    const found = await readableRecords(ctx, reader, recordType, ids, logger);
    const foundIds = [...found.keys()];
    const whole = view === "WHOLE_SUBJECT";
    const [[descriptions, links], notes] = await Promise.all([
      readDetails({ records, pages }, registration, ctx, recordType, foundIds, view),
      // A title-only read is the rejection email. It names the item and skips its notes.
      approvalNotesOf(registration, ctx, foundIds, view),
    ]);
    const withAttachments = whole && registration.attachments === true;
    return new Map(
      foundIds.map((recordId) => [
        recordId,
        {
          recordType,
          recordId,
          title: titleOf(found.get(recordId)),
          descriptionMarkdown: descriptions?.get(recordId) ?? null,
          attachments: withAttachments ? { recordType, recordId, canChange: false as const } : null,
          openPage: links?.get(recordId) ?? null,
          notes: notes.get(recordId) ?? [],
        },
      ]),
    );
  };
  return {
    readRecords,
    readItemIds: (ctx, tx, recordType, ids) =>
      readIn(tx, async () => {
        // Checked after the task's lock, with the reporting line read in the same transaction.
        const fresh = records.securityForWrite(ctx, tx);
        return new Set((await readableRecords(fresh, reader, recordType, ids, logger)).keys());
      }),
  };
}

/** The descriptions and page links of all but titles-only reads. */
async function readDetails(
  { records, pages }: Pick<TaskApprovalRecordsDependencies, "records" | "pages">,
  registration: RecordTypeRegistration,
  ctx: SecurityContext,
  recordType: RecordType,
  ids: string[],
  view: TaskApprovalRecordView,
) {
  if (view === "TITLE_ONLY" || ids.length === 0) return [];
  return Promise.all([
    registration.approvalDetails
      ? registration.approvalDetails(ctx, ids).then(detailsOf)
      : records.describe(ctx, recordType, ids),
    pages.openRecordPage(
      ctx,
      recordType,
      ids.map((id) => ({ id })),
    ),
  ]);
}

function detailsOf(details: Map<string, readonly ApprovalDetail[]>): Map<string, string> {
  return new Map([...details].map(([id, lines]) => [id, describeDetails(lines)]));
}

/** The records among these whose records exist and `ctx` may read, by id. */
async function readableRecords(
  ctx: SecurityContext,
  reader: Pick<ReturnType<typeof createRecordHistoryReaderService>, "readRecords">,
  recordType: RecordType,
  ids: readonly string[],
  logger: Logger,
): Promise<Map<string, Record<string, unknown>>> {
  try {
    const found = await reader.readRecords(ctx, recordType, ids);
    return new Map([...found].map(([id, record]) => [id, record as Record<string, unknown>]));
  } catch (error) {
    // No read grant on the type is a reader who sees no record, not a task that failed.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") {
      logger.info({ recordType, ids: ids.length }, "Approval subject kept from a reader");
      return new Map();
    }
    throw error;
  }
}

function titleOf(record: Record<string, unknown> | undefined): string | null {
  return typeof record?.title === "string" ? record.title : null;
}

/** Notes the type offers an approver. A title-only read does not ask. */
async function approvalNotesOf(
  registration: RecordTypeRegistration,
  ctx: SecurityContext,
  ids: string[],
  view: TaskApprovalRecordView,
): Promise<Map<string, readonly string[]>> {
  if (view === "TITLE_ONLY" || ids.length === 0 || !registration.approvalNotes) return new Map();
  return registration.approvalNotes(ctx, ids);
}
