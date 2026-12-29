import type { Logger } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type {
  FieldChange,
  FieldDescription,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService, moduleOfRecordType } from "../../records";
import { permissionProfilesRepository, type ProfileGrantsChange } from "../../security";
import { customFieldDefinitionRepository } from "../db";
import {
  byPosition,
  type CustomField,
  checkDefinitionChanges,
  checkFieldsInUse,
  historyField,
  type ProcessFieldUses,
  SETTINGS_MODULE,
  withValidShownRules,
} from "../domain";
import { offeredBy } from "./withProcessFields";

const recordHistory = createRecordHistoryService();

/** A record type that takes custom fields, as Settings lists it. */
export interface CustomFieldRecord {
  /** The record type's key, such as `employee`. */
  recordType: RecordType;
  /** What the record type is called, such as People. */
  label: string;
  /** The module that owns the record type: `broccoli` for People and Tasks. */
  module: string;
  /** Whether its records show in a list a field may add a column to. */
  hasList: boolean;
  /** The permission object grants name for its records' sensitive fields; null when its fields can't be sensitive. */
  permissionObject: string | null;
  /** Its own fields, before any module or Settings field. */
  builtInFields: readonly FieldDescription[];
  /** Its module and Settings fields, inactive ones too, in position order. */
  fields: readonly CustomField[];
}

/** What one change to the stored definitions decided: the fields to store and serve, and what the caller gets back. */
export interface DefinitionChange<Result> {
  /** Every field the instance stores after the change, the ones it keeps included. */
  next: readonly CustomField[];
  result: Result;
}

/** One change to the stored definitions, decided inside the transaction that stores it. */
export interface DefinitionDraft {
  /** Every stored field, absent modules' and inactive ones too. */
  stored: readonly CustomField[];
  /** The record types as Settings reads them now, before the change. */
  records: readonly CustomFieldRecord[];
  /** Whether a record or its history holds a value of the field. */
  holdsValue: (field: CustomField) => Promise<boolean>;
  /** The keys of the processes that still read the field. */
  processesUsing: (field: CustomField) => Promise<string[]>;
  /** The profiles, inactive ones too, whose stored grants name the field as sensitive. */
  profilesNaming: (field: CustomField) => Promise<{ key: string; label: string }[]>;
}

/**
 * The custom field definitions of one build: the fields its modules declare and the fields admins
 * add in Settings, stored and served by one instance, which only the start and Settings change.
 */
export interface CustomFieldDefinitions {
  /**
   * Compares this build's declarations with the stored definitions in one transaction, stores them
   * and serves the state it stored; a change that would lose data is refused with
   * `CustomFieldDefinitionsRefused`, storing and serving nothing.
   */
  load: (signal?: AbortSignal) => Promise<readonly CustomField[]>;
  /**
   * Runs one change to the stored definitions under the definitions lock: the change decides the
   * fields, the start's checks run on them, and they are stored and served once the transaction
   * commits, a refused change storing and serving nothing. The caller checks `ctx`.
   */
  change: <Result>(
    change: (
      draft: DefinitionDraft,
    ) => DefinitionChange<Result> | Promise<DefinitionChange<Result>>,
    ctx: SecurityContext,
  ) => Promise<Result>;
  /** The record type's active fields, in position order. */
  served: (recordType: RecordType) => readonly CustomField[];
  /** Every field the instance stores for the record type, absent modules' and inactive ones too; null until a load succeeds. */
  known: (recordType: RecordType) => readonly CustomField[] | null;
  /** Every record type that takes custom fields, with its module and Settings fields, inactive ones too. */
  records: () => Promise<CustomFieldRecord[]>;
}

/** What storing a change needs of the build it belongs to. */
interface DefinitionDependencies {
  /** The fields this build's modules declare. */
  declared: readonly CustomField[];
  /** Every module of the build, with fields or not. */
  moduleIds: readonly string[];
  recordTypes: RecordTypeRegistry;
  /** The record fields processes still read, which must stay active. */
  processes: { fieldsInUse(tx: Tx): Promise<ProcessFieldUses[]> };
  /** Appends the history line of each profile whose grants lose a deleted field's name, in that transaction. */
  appendFieldNamesRemoved: (
    ctx: SecurityContext,
    tx: Tx,
    changes: readonly ProfileGrantsChange[],
  ) => Promise<void>;
  transact: Transact;
  logger: Logger;
}

export function createCustomFieldDefinitions(
  dependencies: DefinitionDependencies,
): CustomFieldDefinitions {
  const { declared, recordTypes, transact, logger } = dependencies;
  const isServed = servedBy(declared);
  // Served only once a load succeeded, so a refused start exposes none.
  let served: readonly CustomField[] = [];
  // Every field the instance stores, absent modules' and inactive ones too; null until a load succeeds.
  let known: readonly CustomField[] | null = null;
  const apply = async <Result>(
    change: (
      draft: DefinitionDraft,
    ) => DefinitionChange<Result> | Promise<DefinitionChange<Result>>,
    ctx: SecurityContext,
    { signal, history = false }: { signal?: AbortSignal; history?: boolean } = {},
  ): Promise<Result> => {
    const decided = await transact(async (tx) => {
      const { stored, decided } = await storeChange(dependencies, tx, change, ctx, signal);
      if (history) await appendDefinitionChanges(ctx, tx, stored, decided.next);
      return decided;
    });
    known = decided.next;
    const active = decided.next.filter((field) => isServed(field) && field.active);
    const { fields, ignored } = withValidShownRules(
      active,
      (recordType) => recordTypes[recordType]?.customFields?.builtInFields ?? [],
    );
    if (ignored.length > 0) {
      const rules = active.flatMap(({ id, recordType, shownWhen }) =>
        ignored.includes(id)
          ? [{ fieldId: id, recordType, controllingFieldId: shownWhen?.field }]
          : [],
      );
      logger.warn({ rules }, "Ignored rules that cannot decide: wrong field or option");
    }
    served = fields.toSorted(byPosition);
    return decided.result;
  };
  return {
    load: async (signal) => {
      await apply(
        ({ stored }) => ({ next: withDeclared(stored, declared), result: undefined }),
        PrincipalSecurityContext.system(),
        { signal },
      );
      return served;
    },
    // Settings changes only: the start's own adds no line, as no tab is open before it.
    change: (change, ctx) => apply(change, ctx, { history: true }),
    served: (recordType) => served.filter((field) => field.recordType === recordType),
    known: (recordType) => known?.filter((field) => field.recordType === recordType) ?? null,
    records: () => Promise.resolve(recordsOf(known ?? [], recordTypes, isServed)),
  };
}

/** One change to the definitions, checked and stored in its own transaction. */
async function storeChange<Result>(
  dependencies: DefinitionDependencies,
  tx: Tx,
  change: (draft: DefinitionDraft) => DefinitionChange<Result> | Promise<DefinitionChange<Result>>,
  ctx: SecurityContext,
  signal?: AbortSignal,
): Promise<{ stored: readonly CustomField[]; decided: DefinitionChange<Result> }> {
  const definitions = customFieldDefinitionRepository(tx);
  await definitions.lock();
  signal?.throwIfAborted();
  const stored = await definitions.findAll();
  const decided = await change(draftOf(dependencies, tx, stored));
  signal?.throwIfAborted();
  await refuseLosses(dependencies, tx, stored, decided.next);
  const removed = stored.filter((field) => !decided.next.some(({ id }) => id === field.id));
  for (const field of removed) await definitions.delete(field.id);
  // A field that is gone leaves no name behind, so a later field with its label reaches no grant.
  const changed = await permissionProfilesRepository(tx).removeFieldNames(
    removed.map(({ id }) => id),
  );
  if (changed.length > 0) await dependencies.appendFieldNamesRemoved(ctx, tx, changed);
  await definitions.save(decided.next);
  signal?.throwIfAborted();
  return { stored, decided };
}

/** Appends a line on each field the change added, changed or removed, so open tabs learn of it. */
async function appendDefinitionChanges(
  ctx: SecurityContext,
  tx: Tx,
  stored: readonly CustomField[],
  next: readonly CustomField[],
): Promise<void> {
  const before = new Map(stored.map((field) => [field.id, field]));
  const after = new Map(next.map((field) => [field.id, field]));
  const ids = [...new Set([...before.keys(), ...after.keys()])];
  for (const operation of ["CREATED", "UPDATED", "DELETED"] as const) {
    const records = ids
      .filter((id) => operationOf(before.get(id), after.get(id)) === operation)
      .map((id) => ({ recordId: id, changes: propertyChanges(before.get(id), after.get(id)) }));
    await recordHistory.appendEdits(ctx, tx, "custom_field", operation, records);
  }
}

function operationOf(before: CustomField | undefined, after: CustomField | undefined) {
  if (!before) return "CREATED";
  return after ? "UPDATED" : "DELETED";
}

/** Each property's old and new value, text as it is and any other value as JSON. */
function propertyChanges(
  before: CustomField | undefined,
  after: CustomField | undefined,
): FieldChange[] {
  const keys = Object.keys({ ...before, ...after }) as (keyof CustomField)[];
  const valueOf = (field: CustomField | undefined, key: keyof CustomField) => {
    const value = field?.[key];
    if (value === undefined) return null;
    return typeof value === "string" ? value : JSON.stringify(value);
  };
  return keys.map((field) => ({
    field,
    oldValue: valueOf(before, field),
    newValue: valueOf(after, field),
  }));
}

/** Refuses what storing this state would lose: the fields processes use first, so no advice to make one inactive covers it. */
async function refuseLosses(
  { declared, moduleIds, recordTypes, processes }: DefinitionDependencies,
  tx: Tx,
  stored: readonly CustomField[],
  next: readonly CustomField[],
): Promise<void> {
  const after = next.filter(servedBy(declared));
  checkFieldsInUse({
    declared: after,
    stored,
    offered: offeredBy(recordTypes, after),
    uses: await processes.fieldsInUse(tx),
    moduleIds,
  });
  checkDefinitionChanges({
    declared: after,
    stored,
    moduleIds,
    fieldsWithValues: await sensitiveFieldsWithValues(tx, recordTypes, stored, after),
  });
}

/** What a change reads of the stored state inside its transaction. */
function draftOf(
  { declared, recordTypes, processes }: DefinitionDependencies,
  tx: Tx,
  stored: readonly CustomField[],
): DefinitionDraft {
  return {
    stored,
    records: recordsOf(stored, recordTypes, servedBy(declared)),
    holdsValue: (field) => holdsValue(tx, recordTypes, field),
    processesUsing: (field) => processesUsing(tx, processes, field),
    profilesNaming: (field) => profilesNaming(tx, field),
  };
}

/** The stored state with this build's declarations: absent modules' fields and Settings fields kept. */
function withDeclared(
  stored: readonly CustomField[],
  declared: readonly CustomField[],
): CustomField[] {
  return [...stored.filter(({ id }) => !declared.some((field) => field.id === id)), ...declared];
}

/** Which fields the instance serves: the ones this build declares and the fields Settings adds; a row it no longer declares stays known. */
function servedBy(declared: readonly CustomField[]): (field: CustomField) => boolean {
  const declaredIds = new Set(declared.map(({ id }) => id));
  return (field) => field.module === SETTINGS_MODULE || declaredIds.has(field.id);
}

/** Every record type that takes custom fields with the fields stored for it, inactive ones too, in position order. */
function recordsOf(
  fields: readonly CustomField[],
  recordTypes: RecordTypeRegistry,
  isServed: (field: CustomField) => boolean,
): CustomFieldRecord[] {
  return Object.entries(recordTypes).flatMap(([recordType, registration]) => {
    const port = registration?.customFields;
    if (!port) return [];
    return [
      {
        recordType: recordType as RecordType,
        label: port.label,
        module: moduleOfRecordType(recordType as RecordType),
        hasList: port.hasList,
        permissionObject: permissionObjectOf(registration),
        builtInFields: port.builtInFields,
        fields: fields
          .filter((field) => field.recordType === recordType && isServed(field))
          .toSorted(byPosition),
      },
    ];
  });
}

/** The permission object grants name for its records' sensitive fields: none on a record type with a record port. */
function permissionObjectOf(registration: RecordTypeRegistration | undefined): string | null {
  if (!registration || !("permissions" in registration) || registration.port) return null;
  return registration.permissions.object;
}

/** The profiles whose stored grants name the field as sensitive, inactive ones too. */
async function profilesNaming(
  tx: Tx,
  field: CustomField,
): Promise<{ key: string; label: string }[]> {
  const rows = await permissionProfilesRepository(tx).list();
  return rows.flatMap(({ key, label, added }) =>
    added.some((grant) => grant.sensitiveFields?.includes(field.id)) ? [{ key, label }] : [],
  );
}

/** Whether a record or its history holds a value of the field. */
async function holdsValue(
  tx: Tx,
  recordTypes: RecordTypeRegistry,
  field: CustomField,
): Promise<boolean> {
  const column = recordTypes[field.recordType]?.customFields?.column;
  if (!column) return false;
  return (
    (await customFieldDefinitionRepository(tx).holdsValues(column, field.id)) ||
    (await recordHistory.holdsValue(tx, field.recordType, historyField(field.id)))
  );
}

/** The keys of the processes that still read the field. */
async function processesUsing(
  tx: Tx,
  processes: { fieldsInUse(tx: Tx): Promise<ProcessFieldUses[]> },
  field: CustomField,
): Promise<string[]> {
  const uses = await processes.fieldsInUse(tx);
  return uses
    .filter(({ dateFields, employeeFields, customFields }) =>
      [...dateFields, ...employeeFields, ...customFields].includes(field.id),
    )
    .map(({ processKey }) => processKey);
}

/** The stored sensitive fields this state declares ordinary whose values some record or its history holds. */
async function sensitiveFieldsWithValues(
  tx: Tx,
  recordTypes: RecordTypeRegistry,
  stored: readonly CustomField[],
  next: readonly CustomField[],
): Promise<Set<string>> {
  const held = new Set<string>();
  for (const field of stored) {
    const madeOrdinary = next.some(({ id, sensitive }) => id === field.id && !sensitive);
    if (!field.sensitive || !madeOrdinary) continue;
    if (await holdsValue(tx, recordTypes, field)) held.add(field.id);
  }
  return held;
}
