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
import {
  requireAgentWriteScope,
  type RecordAction,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  createRecordHistoryReaderService,
  createRecordHistoryService,
  recordFacts,
  recordValueDetails,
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
  securityForWrite,
}: {
  orm: Orm;
  logger: Logger;
  recordTypes: RecordTypeRegistry;
  transact: Transact;
  securityForWrite: Records["securityForWrite"];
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
  const reader = createRecordHistoryReaderService(orm, recordTypes);
  const { canRead, canChange, requireChange, listLabels } = labelAccess(
    orm,
    recordTypes,
    requireType,
    reader,
  );
  return {
    listLabels,
    requireChange,
    setLabels: (ctx, recordType, recordId, ids) => {
      let details: Record<string, unknown> | undefined;
      return logRefusal(
        logger,
        "set",
        recordType,
        async () => {
          requireAgentWriteScope(ctx);
          const registration = requireType(recordType, CHANGE_REFUSAL);
          const record = canonicalRecord({ recordType, recordId }, registration);
          if ("permissions" in registration && registration.property) {
            const { object } = registration.permissions;
            // A shared record is read by its sharing, which a read grant alone does not tell.
            const { sharing } = registration.property;
            const readable = !sharing || (await canRead(ctx, record));
            return transact(async (tx) => {
              const checked = securityForWrite(ctx, tx);
              const facts = await recordFacts(registration, record.recordId, tx);
              const refuse = (action: RecordAction) => {
                details = {
                  action,
                  object,
                  recordId: record.recordId,
                  property: registration.property?.name,
                  ...recordValueDetails(facts?.record),
                };
                return new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
              };
              if (!facts || !readable) throw refuse("read");
              try {
                if (!sharing)
                  await checked.requireInScope(object, "read", facts.subject, facts.record);
              } catch (error) {
                if (error instanceof ApplicationError && error.code === "FORBIDDEN")
                  throw refuse("read");
                throw error;
              }
              if (!(await canUpdate(checked, object, facts))) throw refuse("update");
              return replaceLabels(ctx, tx, record, assignedLabelIds(ids));
            });
          }
          await requireChange(ctx, record);
          if (!(await canRead(ctx, record)))
            throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
          return transact((tx) => replaceLabels(ctx, tx, record, assignedLabelIds(ids)));
        },
        () => details,
      );
    },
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
      return { labels, canChange: await canChange(ctx, recordType, recordId) };
    },
  };
}

function labelAccess(
  orm: Orm,
  recordTypes: RecordTypeRegistry,
  requireType: (recordType: RecordType, refusal: string) => RecordTypeRegistration,
  reader: ReturnType<typeof createRecordHistoryReaderService>,
) {
  const canRead = async (ctx: SecurityContext, { recordType, recordId }: LabelRecord) =>
    (await reader.filterReadable(ctx, recordType, [recordId])).includes(recordId);
  const canChange = async (ctx: SecurityContext, recordType: RecordType, recordId: string) =>
    mayChangeLabels(ctx, requireType(recordType, CHANGE_REFUSAL), recordId);
  const requireChange = async (ctx: SecurityContext, asked: LabelRecord) => {
    requireAgentWriteScope(ctx);
    const registration = requireType(asked.recordType, CHANGE_REFUSAL);
    const record = canonicalRecord(asked, registration);
    if (
      !(await canChange(ctx, record.recordType, record.recordId)) ||
      (!("permissions" in registration && registration.property) &&
        !(await registration.loadRecords([record.recordId])).has(record.recordId))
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
      "permissions" in registration && registration.property
        ? registration.property.readRecords(ids)
        : registration.loadRecords(ids),
    ]);
    const visible = readable.filter((id) => records.has(id));
    const byId = await recordLabelRepository(orm).list(recordType, visible);
    // A reassignment during the read must not expose labels added by the new reader.
    const stillReadable = await reader.filterReadable(ctx, recordType, visible);
    return new Map(stillReadable.map((id) => [id, byId.get(id)!.map(labelOf)]));
  };
  return { canRead, canChange, requireChange, listLabels };
}

async function mayChangeLabels(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  recordId: string,
): Promise<boolean> {
  if ("readableIds" in registration) {
    return (await registration.editableIds?.(ctx, [recordId]))?.has(recordId) === true;
  }
  const facts = await recordFacts(registration, recordId);
  return facts !== null && canUpdate(ctx, registration.permissions.object, facts);
}

async function canUpdate(
  ctx: SecurityContext,
  object: Parameters<SecurityContext["recordAccess"]>[0],
  { subject, record }: NonNullable<Awaited<ReturnType<typeof recordFacts>>>,
): Promise<boolean> {
  return (await ctx.recordAccess(object, [subject], record)).get(subject)?.canUpdate === true;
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
  details?: () => Record<string, unknown> | undefined,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApplicationError) {
      logger.warn(
        { operation, recordType, code: error.code, ...details?.() },
        "Record labels refused",
      );
    } else {
      logger.error({ operation, recordType }, "Record labels failed");
    }
    throw error;
  }
}
