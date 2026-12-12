import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type {
  Label,
  Records,
  RecordType,
  RecordTypeRegistry,
  TrustedRecords,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createRecordHistoryReaderService,
  createRecordHistoryService,
  registrationOf,
} from "../../records";
import { labelRepository, recordLabelRepository } from "../db";
import { assignedLabelIds, labelOf } from "../domain";

export interface LabelRecord {
  recordType: RecordType;
  recordId: string;
}

export interface RecordLabelService {
  listLabels: Records["listLabels"];
  setLabels: Records["setLabels"];
  setTrusted(
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    recordId: string,
    labelIds: readonly string[],
  ): Promise<Label[]>;
  deleteLabels(tx: Tx, ...args: Parameters<TrustedRecords["deleteLabels"]>): Promise<void>;
  requireChange(ctx: SecurityContext, record: LabelRecord): Promise<void>;
  readRecord(
    ctx: SecurityContext,
    record: LabelRecord,
  ): Promise<{ labels: Label[]; canChange: boolean }>;
}

interface RecordLabelChange extends LabelRecord {
  added: number;
  removed: number;
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    "labels.recordChanged": RecordLabelChange;
  }
}

export function createRecordLabelService({
  orm,
  logger,
  recordTypes,
}: {
  orm: Orm;
  logger: Logger;
  recordTypes: RecordTypeRegistry;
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
  const { canChange, requireChange, listLabels } = labelAccess(orm, recordTypes, requireType);
  const set = (
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    askedId: string,
    ids: readonly string[],
    check?: typeof requireChange,
  ) =>
    logRefusal(logger, "set", recordType, async () => {
      const registration = requireType(recordType, CHANGE_REFUSAL);
      const recordId = registration.canonicalId(askedId);
      if (!recordId) throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
      const record = { recordType, recordId };
      // Check existence after taking the lock shared with record deletion.
      await recordLabelRepository(tx).lock(recordType, recordId);
      await check?.(ctx, record);
      return replaceLabels(ctx, tx, record, assignedLabelIds(ids));
    });
  return {
    listLabels,
    requireChange,
    setLabels: (ctx, tx, recordType, recordId, ids) =>
      set(ctx, tx, recordType, recordId, ids, requireChange),
    setTrusted: (ctx, tx, recordType, recordId, ids) => set(ctx, tx, recordType, recordId, ids),
    deleteLabels: (tx, recordType, recordIds) =>
      logRefusal(logger, "delete", recordType, async () => {
        const registration = registered(recordType);
        if (!registration) return;
        const ids = [
          ...new Set(recordIds.flatMap((id) => registration.canonicalId(id) ?? [])),
        ].sort();
        await deleteRecordLabels(tx, recordType, ids);
      }),
    readRecord: async (ctx, { recordType, recordId: askedId }) => {
      const registration = requireType(recordType, READ_REFUSAL);
      const recordId = registration.canonicalId(askedId);
      const labels = recordId && (await listLabels(ctx, recordType, [recordId])).get(recordId);
      if (!recordId || !labels) throw new ApplicationError("FORBIDDEN", READ_REFUSAL);
      return { labels, canChange: await canChange(ctx, { recordType, recordId }) };
    },
  };
}

function labelAccess(
  orm: Orm,
  recordTypes: RecordTypeRegistry,
  requireType: (
    recordType: RecordType,
    refusal: string,
  ) => NonNullable<ReturnType<typeof registrationOf>>,
) {
  const reader = createRecordHistoryReaderService(orm, recordTypes);
  const canChange = async (ctx: SecurityContext, { recordType, recordId }: LabelRecord) =>
    (await reader.readAccess(ctx, recordType, [recordId])).get(recordId)?.canUpdate === true;
  const requireChange = async (ctx: SecurityContext, record: LabelRecord) => {
    const registration = requireType(record.recordType, CHANGE_REFUSAL);
    const recordId = registration.canonicalId(record.recordId);
    if (
      !recordId ||
      !(await canChange(ctx, { ...record, recordId })) ||
      !(await registration.loadRecords([recordId])).has(recordId)
    ) {
      throw new ApplicationError("FORBIDDEN", CHANGE_REFUSAL);
    }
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
  return { canChange, requireChange, listLabels };
}

const READ_REFUSAL = "You cannot read these labels.";
const CHANGE_REFUSAL = "You cannot change labels on this record.";

async function deleteRecordLabels(tx: Tx, recordType: RecordType, ids: readonly string[]) {
  if (!ids.length) return;
  const repository = recordLabelRepository(tx);
  for (const id of ids) await repository.lock(recordType, id);
  const counts = new Map<string, number>();
  for (const { recordId } of await repository.deleteRecords(recordType, ids)) {
    counts.set(recordId, (counts.get(recordId) ?? 0) + 1);
  }
  for (const [recordId, removed] of counts) {
    tx.publish("labels.recordChanged", { recordType, recordId, added: 0, removed });
  }
}

async function replaceLabels(
  ctx: SecurityContext,
  tx: Tx,
  { recordType, recordId }: LabelRecord,
  ids: readonly string[],
): Promise<Label[]> {
  const repository = recordLabelRepository(tx);
  const previous = (await repository.list(recordType, [recordId])).get(recordId)!;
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
        changes: [
          {
            field: "labels",
            oldValue: JSON.stringify(previous.map(({ name }) => name)),
            newValue: JSON.stringify(next.map(({ name }) => name)),
          },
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
