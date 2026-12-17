import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { ormOf, Transaction, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldDescription,
  Records,
  RecordStorage,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { lockRecordRow } from "../db";
import { editableFieldsOf, recordFacts } from "../domain";
import {
  type FieldColumns,
  columnsOfField,
  lockColumnsOf,
  writeFieldColumns,
} from "./recordFieldColumns";
import { createRecordHistoryService, type RecordHistoryService } from "./recordHistoryService";
import {
  type FieldValueChange,
  type WritableFieldDescription,
  historyChangeOf,
  labelsOf,
  normalizeFieldValue,
  sameFieldValue,
  storedFieldValue,
} from "./recordFieldValue";
import { recordSourceOf } from "./recordSourceOf";

/** Saves the plain fields of a module's records, checked against the type's fields and rights. */
export interface RecordFieldSaveService {
  /**
   * Saves one plain field inside `tx`: refuses a connected agent without write scope, then locks the
   * row and judges the type's `editableFields` and the caller's `editableIds` or grants on it; a
   * record that is gone or not the caller's is refused alike, as a field they cannot change. It then
   * validates the value by the field's kind, leaving an unchanged value alone, writes the column,
   * appends one UPDATED history line with EDITED_DIRECTLY, and calls the type's `fieldSaved` in the
   * same transaction.
   */
  saveField: (
    ctx: SecurityContext,
    tx: Tx,
    change: { recordType: RecordType; recordId: string; field: string; value: unknown },
  ) => Promise<void>;
  /** Saves several plain fields with one row update and one history line, then `fieldSaved` per change. */
  saveFields: (
    ctx: SecurityContext,
    tx: Tx,
    change: {
      recordType: RecordType;
      recordId: string;
      values: Readonly<Record<string, unknown>>;
    },
  ) => Promise<void>;
}

export function createRecordFieldSaveService({
  recordTypes,
  employees,
  logger,
  securityForWrite,
}: {
  recordTypes: () => RecordTypeRegistry;
  employees: Employees;
  logger: Logger;
  securityForWrite: Records["securityForWrite"];
}): RecordFieldSaveService {
  const dependencies = {
    recordTypes,
    employees,
    logger,
    securityForWrite,
    history: createRecordHistoryService(),
  };
  return {
    saveField: (ctx, tx, { recordType, recordId, field, value }) =>
      save(dependencies, ctx, tx, recordType, recordId, [[field, value]]),
    saveFields: (ctx, tx, { recordType, recordId, values }) =>
      save(dependencies, ctx, tx, recordType, recordId, Object.entries(values)),
  };
}

/** What a save reads and writes with: the registry, people, log, transaction binding and history. */
type Dependencies = {
  recordTypes: () => RecordTypeRegistry;
  employees: Employees;
  logger: Logger;
  securityForWrite: Records["securityForWrite"];
  history: RecordHistoryService;
};

/** Saves these fields of one record, then its history line, then the module's hook for each change. */
async function save(
  dependencies: Dependencies,
  ctx: SecurityContext,
  tx: Tx,
  recordType: RecordType,
  recordId: string,
  sent: readonly (readonly [string, unknown])[],
): Promise<void> {
  const { recordTypes, logger } = dependencies;
  const registry = recordTypes();
  const source = sourceOf(registry, recordType, recordId, sent);
  try {
    requireAgentWriteScope(ctx);
    const checked = dependencies.securityForWrite(ctx, tx);
    const current = await lockRecordRow(
      tx,
      source.storage,
      source.id,
      lockColumnsOf(source.fields),
    );
    if (!current) throw cannotChange(source.label, sent[0]?.[0] ?? "");
    const fields = sent.map(([field]) => field);
    const before = await requireEditable(checked, tx, source, fields);
    const changed = await changedFieldsOf(dependencies, checked, registry, source, sent, current);
    if (changed.length === 0) return;
    await writeAndCheckDestination(checked, tx, source, fields, changed, before);
    await appendHistory(dependencies, ctx, tx, registry, source, recordType, changed);
    for (const change of changed) {
      await callFieldSaved(ctx, tx, source.registration, source.id, change);
    }
    logger.info(
      {
        recordType,
        recordId: source.id,
        fields: changed.map(({ description }) => description.name),
        outcome: "pending_commit",
      },
      "Record field changes pending commit",
    );
  } catch (error) {
    logRefused(logger, { recordType, recordId, fields: sent.map(([field]) => field) }, error);
    throw error;
  }
}

/** The fields whose value changed, each normalized as its column stores it. */
async function changedFieldsOf(
  { employees }: Dependencies,
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  source: RecordSource,
  sent: readonly (readonly [string, unknown])[],
  current: Record<string, unknown>,
): Promise<ChangedField[]> {
  const normalized = await Promise.all(
    source.fields.map(async ({ description, columns }, index) => ({
      description,
      columns,
      oldValue: storedFieldValue(description.kind, current[description.name]),
      newValue: await normalizeFieldValue(ctx, registry, employees, description, sent[index]![1]),
    })),
  );
  return normalized.filter(
    ({ description, oldValue, newValue }) => !sameFieldValue(description.kind, oldValue, newValue),
  );
}

/** A refused property change rolls back the write even if the caller continues the transaction. */
async function writeAndCheckDestination(
  ctx: SecurityContext,
  tx: Tx,
  { registration, storage, id, label }: RecordSource,
  fields: readonly string[],
  changed: readonly ChangedField[],
  before: Awaited<ReturnType<typeof requireEditable>>,
): Promise<void> {
  if (!before || !("permissions" in registration) || !registration.property) {
    return writeFieldColumns(tx, storage, id, changed);
  }
  // The property's expression can depend on several columns or database normalization.
  await ormOf(tx).transaction(async (orm) => {
    const pending = new Transaction(orm, tx.hop);
    try {
      await writeFieldColumns(pending, storage, id, changed);
      const after = await recordFacts(registration, id, pending);
      if (!after) throw cannotChange(label, fields[0] ?? "");
      if (after.storedValue !== before.storedValue) {
        await ctx.requireWrite(registration.permissions.object, [after.subject], fields, {
          record: after.record,
        });
      }
    } finally {
      pending.end();
    }
  });
}

/** Appends one UPDATED history line for every changed field, with its labels. */
async function appendHistory(
  { history, employees }: Dependencies,
  ctx: SecurityContext,
  tx: Tx,
  registry: RecordTypeRegistry,
  source: RecordSource,
  recordType: RecordType,
  changed: readonly ChangedField[],
): Promise<void> {
  const labels = await labelsOf(ctx, tx, registry, employees, changed);
  const changes = changed.map(({ description, oldValue, newValue }) =>
    historyChangeOf(description, oldValue, newValue, labels),
  );
  await history.append(ctx, tx, {
    recordType,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: source.id, changes }],
  });
}

/** Refuses a field the caller may not change: by the type's own rule, or by their update grant. */
async function requireEditable(
  ctx: SecurityContext,
  tx: Tx,
  source: RecordSource,
  fields: readonly string[],
) {
  const { registration, id, label } = source;
  if ("readableIds" in registration) {
    const editable = registration.editableIds
      ? await registration.editableIds(ctx, [id])
      : new Set<string>();
    if (!editable.has(id)) throw cannotChange(label, fields[0] ?? "");
    return;
  }
  const facts = await recordFacts(registration, id, tx);
  if (!facts) throw cannotChange(label, fields[0] ?? "");
  await ctx.requireWrite(registration.permissions.object, [facts.subject], fields, {
    record: facts.record,
  });
  return facts;
}

/** A record type's table, its record's canonical id, and the fields to save with their columns. */
interface RecordSource {
  registration: RecordTypeRegistration;
  storage: RecordStorage;
  id: string;
  label: string;
  fields: readonly { description: WritableFieldDescription; columns: FieldColumns }[];
}

/** A field whose value changed, under its columns, with the values before and after. */
interface ChangedField extends FieldValueChange {
  columns: FieldColumns;
}

/** Reads and refuses the type's storage, its editable fields and each field's column. */
function sourceOf(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  recordId: string,
  sent: readonly (readonly [string, unknown])[],
): RecordSource {
  const { registration, port, storage, id, label } = recordSourceOf(registry, {
    recordType,
    recordId,
  });
  const names = sent.map(([field]) => field);
  if (!registration || !port || !storage || !id) {
    throw cannotChange(label, names[0] ?? "");
  }
  const editable = editableFieldsOf(registration);
  const unknown = names.find((field) => !editable.includes(field));
  if (unknown !== undefined) {
    throw new ApplicationError("INVALID_INPUT", `${label} has no field called ${unknown}.`, [
      { field: unknown, code: "unknown" },
    ]);
  }
  const fields = sent.map(([field]) => {
    const description = writableDescriptionOf(port.fields.find((each) => each.name === field));
    const columns = description ? columnsOfField(storage, field, description.kind) : undefined;
    if (!description || !columns) throw cannotChange(label, field);
    return { description, columns };
  });
  return { registration, storage, id, label, fields };
}

/** The field as a save sees it, or undefined for a read-only date-time field. */
function writableDescriptionOf(
  field: FieldDescription | undefined,
): WritableFieldDescription | undefined {
  if (!field || field.kind === "datetime") return undefined;
  return { ...field, kind: field.kind };
}

/** Calls the type's `fieldSaved` for one change; an ApplicationError becomes a refusal under its field. */
async function callFieldSaved(
  ctx: SecurityContext,
  tx: Tx,
  registration: RecordTypeRegistration,
  recordId: string,
  { description, oldValue, newValue }: ChangedField,
): Promise<void> {
  if (!registration.fieldSaved) return;
  try {
    await registration.fieldSaved(ctx, tx, {
      recordId,
      field: description.name,
      oldValue,
      newValue,
    });
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    const { message } = error;
    throw new ApplicationError("INVALID_INPUT", message, [
      { field: description.name, code: "refused", message },
    ]);
  }
}

/** A refusal naming the field the caller cannot change. */
function cannotChange(label: string, field: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", `You can't change this ${label.toLowerCase()}.`, [
    { field, code: "not_editable" },
  ]);
}

/** Logs why a save left the record unchanged, with ids and outcomes only. */
function logRefused(
  logger: Logger,
  context: { recordType: RecordType; recordId: string; fields: readonly string[] },
  error: unknown,
): void {
  const refused =
    error instanceof ApplicationError &&
    ["INVALID_INPUT", "FORBIDDEN", "NOT_FOUND"].includes(error.code);
  const details = {
    ...context,
    outcome: refused ? "refused" : "failed",
    code: error instanceof ApplicationError ? error.code.toLowerCase() : "unexpected",
  };
  if (refused) logger.info(details, "Record field save refused");
  else logger.error(details, "Record field save failed");
}
