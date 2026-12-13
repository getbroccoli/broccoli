import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type {
  Label,
  Records,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
  TrustedRecords,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  createRecordHistoryReaderService,
  createRecordHistoryService,
  registrationOf,
} from "../../records";
import { labelRepository, listRecordLabelsForReplacement, recordLabelRepository } from "../db";
import { assignedLabelIds, labelOf } from "../domain";

export interface RecordLabelService {
  listLabels: Records["listLabels"];
  setLabels: Records["setLabels"];
  setTrusted: (tx: Tx, ...args: Parameters<TrustedRecords["setLabels"]>) => Promise<Label[]>;
  deleteLabels: (tx: Tx, ...args: Parameters<TrustedRecords["deleteLabels"]>) => Promise<void>;
  requireChange: (ctx: SecurityContext, record: LabelRecord) => Promise<LabelRecord>;
  readRecord: (
    ctx: SecurityContext,
    record: LabelRecord,
  ) => Promise<{ labels: Label[]; canChange: boolean }>;
}

export interface LabelRecord {
  recordType: RecordType;
  recordId: string;
}

export function createRecordLabelService({
  orm,
  logger,
  recordTypes,
  transact,
}: {
  orm: Orm;
  logger: Logger;
  recordTypes: RecordTypeRegistry;
  transact: Transact;
}): RecordLabelService {
  const registered = (recordType: RecordType) => {
    const registration = registrationOf(recordTypes, recordType);
    return registration?.labels ? registration : undefined;
  };
  const requireType = (recordType: RecordType, refusal: string) => {
    const registration = registered(recordType);
    if (!registration) throw new ApplicationError("FORBIDDEN", refusal);
    return registration;
  };
  const { canRead, requireChange, listLabels } = labelAccess(orm, recordTypes, requireType);
  return {
    listLabels,
    requireChange,
    setLabels: (ctx, recordType, recordId, ids) =>
      logRefusal(logger, "set", recordType, async () => {
        const record = await requireChange(ctx, { recordType, recordId });
        if (!(await canRead(ctx, record))) {
          throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
        }
        const labelIds = assignedLabelIds(ids);
        // shortcut: Record deletion can leave hidden links. Labels are never hard-deleted and record IDs are never reused.
        return transact((tx) => replaceLabels(ctx, tx, record, labelIds));
      }),
    setTrusted: (tx, ctx, recordType, recordId, ids) =>
      logRefusal(logger, "set", recordType, () => {
        const registration = requireType(recordType, CHANGE_REFUSAL);
        const record = canonicalRecord({ recordType, recordId }, registration);
        return replaceLabels(ctx, tx, record, assignedLabelIds(ids));
      }),
    deleteLabels: (tx, recordType, recordIds) =>
      logRefusal(logger, "delete", recordType, async () => {
        const registration = registered(recordType);
        if (!registration) return;
        const ids = recordIds.flatMap((id) => registration.canonicalId(id) ?? []);
        await recordLabelRepository(tx).deleteRecords(recordType, ids);
      }),
    readRecord: async (ctx, { recordType, recordId: askedId }) => {
      const registration = requireType(recordType, READ_REFUSAL);
      const recordId = registration.canonicalId(askedId);
      const labels = recordId && (await listLabels(ctx, recordType, [recordId])).get(recordId);
      if (!recordId || !labels) throw new ApplicationError("FORBIDDEN", READ_REFUSAL);
      return { labels, canChange: await canChange(ctx, registration, recordId) };
    },
  };
}

function labelAccess(
  orm: Orm,
  recordTypes: RecordTypeRegistry,
  requireType: (recordType: RecordType, refusal: string) => RecordTypeRegistration,
) {
  const reader = createRecordHistoryReaderService(orm, recordTypes);
  const canRead = async (ctx: SecurityContext, { recordType, recordId }: LabelRecord) =>
    (await reader.filterReadable(ctx, recordType, [recordId])).includes(recordId);
  const requireChange = async (ctx: SecurityContext, asked: LabelRecord) => {
    requireAgentWriteScope(ctx);
    const registration = requireType(asked.recordType, CHANGE_REFUSAL);
    const record = canonicalRecord(asked, registration);
    if (
      !(await canChange(ctx, registration, record.recordId)) ||
      !(await registration.loadRecords([record.recordId])).has(record.recordId)
    ) {
      throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
    }
    return record;
  };
  const listLabels: Records["listLabels"] = async (ctx, recordType, recordIds) => {
    const registration = requireType(recordType, READ_REFUSAL);
    const ids = [...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? []))];
    if (!ids.length) return new Map();
    const [readable, records] = await Promise.all([
      reader.filterReadable(ctx, recordType, ids),
      registration.loadRecords(ids),
    ]);
    const visible = readable.filter((id) => records.has(id));
    const byId = await recordLabelRepository(orm).list(recordType, visible);
    // A reassignment during the read must not expose labels added by the new reader.
    const stillReadable = await reader.filterReadable(ctx, recordType, visible);
    return new Map(stillReadable.map((id) => [id, byId.get(id)!.map(labelOf)]));
  };
  return { canRead, requireChange, listLabels };
}

async function canChange(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  recordId: string,
): Promise<boolean> {
  if ("readableIds" in registration) {
    const editable = await registration.editableIds?.(ctx, [recordId]);
    return editable?.has(recordId) === true;
  }
  const subjects = await registration.subjectsOf([recordId]);
  const subject = subjects.get(recordId);
  if (subject === undefined) return false;
  const access = await ctx.recordAccess(registration.permissions.object, [subject]);
  return access.get(subject)?.canUpdate === true;
}

function canonicalRecord(
  { recordType, recordId }: LabelRecord,
  registration: RecordTypeRegistration,
): LabelRecord {
  const canonicalId = registration.canonicalId(recordId);
  if (!canonicalId) throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
  return { recordType, recordId: canonicalId };
}

const READ_REFUSAL = "You cannot read these labels.";
const CHANGE_REFUSAL = "You cannot change labels on this record.";

/** The history field a record's labels change, one change per label added or removed. */
const LABELS_FIELD = "labels";

async function replaceLabels(
  ctx: SecurityContext,
  tx: Tx,
  { recordType, recordId }: LabelRecord,
  ids: readonly string[],
): Promise<Label[]> {
  const previous = await listRecordLabelsForReplacement(tx, recordType, recordId);
  const next = await labelRepository(tx).findForAssignment(ids);
  if (next.length !== ids.length) throw new ApplicationError("INVALID_INPUT", "Label not found.");
  const had = new Set(previous.map(({ id }) => id));
  const kept = new Set(ids);
  const added = next.filter(({ id }) => !had.has(id));
  if (added.some(({ archivedAt }) => archivedAt !== null)) {
    throw new ApplicationError("INVALID_INPUT", "This label is archived.");
  }
  const removed = previous.filter(({ id }) => !kept.has(id));
  if (added.length || removed.length) {
    const repository = recordLabelRepository(tx);
    await repository.remove(
      recordType,
      recordId,
      removed.map(({ id }) => id),
    );
    await repository.add(
      recordType,
      recordId,
      added.map(({ id }) => id),
    );
    await createRecordHistoryService().appendEdits(ctx, tx, recordType, "UPDATED", [
      {
        recordId,
        // One change per label, as attachments do, so history reads "added the label Bug".
        changes: [
          ...added.map(({ name }) => ({ field: LABELS_FIELD, oldValue: null, newValue: name })),
          ...removed.map(({ name }) => ({ field: LABELS_FIELD, oldValue: name, newValue: null })),
        ],
      },
    ]);
    tx.publish("labels.recordChanged", {
      recordType,
      recordId,
      added: added.length,
      removed: removed.length,
    });
  }
  return next.map(labelOf);
}

async function logRefusal<T>(
  logger: Logger,
  operation: string,
  recordType: RecordType,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApplicationError) {
      logger.warn({ operation, recordType, code: error.code }, "Record labels refused");
    } else {
      logger.error({ operation, recordType }, "Record labels failed");
    }
    throw error;
  }
}
