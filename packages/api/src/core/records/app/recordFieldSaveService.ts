import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { getTableColumns } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { eq, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldDescription,
  RecordStorage,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { registrationOf } from "../domain";
import { createRecordHistoryService, type RecordHistoryService } from "./recordHistoryService";
import {
  type FieldValueChange,
  historyChangeOf,
  labelsOf,
  normalizeFieldValue,
  sameFieldValue,
  storedFieldValue,
} from "./recordFieldValue";

/** Saves the plain fields of a module's records, checked against the type's fields and rights. */
export interface RecordFieldSaveService {
  /**
   * Saves one plain field inside `tx`: refuses a connected agent without write scope, checks the
   * type's storage and `editableFields`, locks the row, then judges the caller's `editableIds` or
   * grants on it and validates the value by the field's kind, leaving an unchanged value alone. Then writes the column, appends one UPDATED history line with
   * EDITED_DIRECTLY, and calls the type's `fieldSaved` in the same transaction.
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
}: {
  recordTypes: () => RecordTypeRegistry;
  employees: Employees;
  logger: Logger;
}): RecordFieldSaveService {
  const dependencies = {
    recordTypes,
    employees,
    logger,
    history: createRecordHistoryService(),
  };
  return {
    saveField: (ctx, tx, { recordType, recordId, field, value }) =>
      save(dependencies, ctx, tx, recordType, recordId, [[field, value]]),
    saveFields: (ctx, tx, { recordType, recordId, values }) =>
      save(dependencies, ctx, tx, recordType, recordId, Object.entries(values)),
  };
}

/** What a save reads and writes with: the registry, people, log and history. */
type Dependencies = {
  recordTypes: () => RecordTypeRegistry;
  employees: Employees;
  logger: Logger;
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
    const current = await lockRow(tx, source.storage, source.id);
    if (!current) throw new ApplicationError("NOT_FOUND", "There is no such record.");
    await requireEditable(
      ctx,
      source,
      sent.map(([field]) => field),
    );
    const changed = await changedFieldsOf(dependencies, ctx, registry, source, sent, current);
    if (changed.length === 0) return;
    await writeFields(tx, source.storage, source.id, changed);
    await appendHistory(dependencies, ctx, tx, registry, source, recordType, changed);
    for (const change of changed) {
      await callFieldSaved(ctx, tx, source.registration, source.id, change);
    }
    logger.info(
      { recordType, recordId: source.id, fields: fieldNamesOf(changed), outcome: "saved" },
      "Record fields saved",
    );
  } catch (error) {
    logRefused(logger, { recordType, recordId, fields: sent.map(([field]) => field) }, error);
    throw error;
  }
}

/** The record's row under its lock, each mapped column under its field name, or null when it is gone. */
async function lockRow(
  tx: Tx,
  storage: RecordStorage,
  id: string,
): Promise<Record<string, unknown> | null> {
  // Drizzle cannot select from a generic table type, only from a table.
  const table: PgTable = storage.table;
  const [row] = await ormOf(tx)
    .select({ ...storage.columns })
    .from(table)
    .where(eq(storage.id, id))
    .for("update");
  return row ?? null;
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
    source.fields.map(async ({ description, column }, index) => ({
      description,
      column,
      oldValue: storedFieldValue(description.kind, current[description.name]),
      newValue: await normalizeFieldValue(ctx, registry, employees, description, sent[index]![1]),
    })),
  );
  return normalized.filter(
    ({ description, oldValue, newValue }) => !sameFieldValue(description.kind, oldValue, newValue),
  );
}

/** Writes each changed field's column in one row update, under the row's lock. */
async function writeFields(
  tx: Tx,
  storage: RecordStorage,
  id: string,
  changed: readonly ChangedField[],
): Promise<void> {
  const table: PgTable = storage.table;
  const properties = propertyKeysOf(table);
  await ormOf(tx)
    .update(table)
    .set(
      Object.fromEntries(
        changed.map(({ column, newValue }) => [
          // Drizzle sets a column by its property key, not its SQL name.
          properties.get(column) ?? column.name,
          newValue,
        ]),
      ),
    )
    .where(eq(storage.id, id));
}

/** Each column of the table under the property key Drizzle sets it by. */
function propertyKeysOf(table: PgTable): Map<AnyPgColumn, string> {
  return new Map(
    Object.entries(getTableColumns(table)).map(([property, column]) => [
      column as AnyPgColumn,
      property,
    ]),
  );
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
  source: RecordSource,
  fields: readonly string[],
): Promise<void> {
  const { registration, id, label } = source;
  if ("readableIds" in registration) {
    const editable = registration.editableIds
      ? await registration.editableIds(ctx, [id])
      : new Set<string>();
    if (!editable.has(id)) throw cannotChange(label, fields[0] ?? "");
    return;
  }
  const subject = (await registration.subjectsOf([id])).get(id);
  if (!subject) throw cannotChange(label, fields[0] ?? "");
  await ctx.requireWrite(registration.permissions.object, [subject], fields);
}

/** A record type's table, its record's canonical id, and the fields to save with their columns. */
interface RecordSource {
  registration: RecordTypeRegistration;
  storage: RecordStorage;
  id: string;
  label: string;
  fields: readonly { description: FieldDescription; column: AnyPgColumn }[];
}

/** A field whose value changed, under its column, with the values before and after. */
interface ChangedField extends FieldValueChange {
  column: AnyPgColumn;
}

/** Reads and refuses the type's storage, its editable fields and each field's column. */
function sourceOf(
  registry: RecordTypeRegistry,
  recordType: RecordType,
  recordId: string,
  sent: readonly (readonly [string, unknown])[],
): RecordSource {
  const registration = registrationOf(registry, recordType);
  const port = registration?.port;
  const storage = port?.storage;
  const id = registration?.canonicalId(recordId) ?? null;
  const label = port?.label ?? recordType;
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
    const description = port.fields.find((each) => each.name === field);
    const column = storage.columns[field];
    if (!description || !column) throw cannotChange(label, field);
    return { description, column };
  });
  return { registration, storage, id, label, fields };
}

/** The fields a record type's updates may change, as a scoped type or its own rule names them. */
function editableFieldsOf(registration: RecordTypeRegistration): readonly string[] {
  return "permissions" in registration
    ? registration.permissions.editableFields
    : (registration.editableFields ?? []);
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

function fieldNamesOf(changed: readonly ChangedField[]): string[] {
  return changed.map(({ description }) => description.name);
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
