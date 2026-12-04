import { ApplicationError, type FieldError, invalidInput, type Logger } from "@broccoli/sdk";
import type { CustomFieldValue, CustomFieldValues } from "@broccoli/sdk/customFields";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { Employee, Employees } from "@broccoli/sdk/employees";
import type {
  FieldChange,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";
import type { RecordScope, SecurityContext } from "@broccoli/sdk/security";

import { createRecordHistoryReaderService, createRecordHistoryService } from "../../records";
import { customFieldDefinitionRepository } from "../db";
import { withProcessFields } from "./withProcessFields";
import {
  type CustomField,
  type CustomFieldHosts,
  checkDefinitionChanges,
  checkFieldsInUse,
  changesOf,
  type DeclaringModule,
  historyField,
  missingPeople,
  parseDeclarations,
  parseSent,
  personIds,
  refusal,
  withSent,
} from "../domain";

/**
 * The custom fields modules declare on record types other modules own: their definitions, checked
 * at start and against the stored ones once migrated, and their values, checked on every write.
 */
export interface CustomFields {
  /**
   * Compares the declarations with the stored definitions in one transaction and stores them, then
   * serves the active ones; refuses a change that would lose data with
   * `CustomFieldDefinitionsRefused`, storing nothing and serving none.
   */
  load: () => Promise<void>;
  /**
   * The registry with each host's active fields among its editable fields, its person fields among
   * its references and its process employee fields, and its date fields among its process date
   * fields when it has date triggers.
   */
  addTo: (registry: RecordTypeRegistry) => RecordTypeRegistry;
  /**
   * The active fields of a record type the caller may read on records with these subjects, such
   * as their read scope, in position order; none for no subjects.
   */
  readableCustomFields: (
    ctx: SecurityContext,
    recordType: RecordType,
    subjects: RecordScope,
  ) => Promise<CustomField[]>;
  /** Every active field the caller may read on each of these records, empty ones included, in position order, by id; one query. */
  readValues: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => Promise<Map<string, CustomFieldReading[]>>;
  /**
   * The record's values after the ones sent and the history changes they make. Refuses, naming
   * each field, a field nobody may write here with FORBIDDEN, and with INVALID_INPUT an unknown
   * or inactive field, a value of the wrong kind, an unknown option and an unknown person.
   */
  change: (
    ctx: SecurityContext,
    tx: Tx,
    input: {
      recordType: RecordType;
      current: CustomFieldValues;
      sent: readonly CustomFieldValueInput[];
    },
  ) => Promise<{ values: CustomFieldValues; changes: FieldChange[] }>;
}

/** One field's value on a record, null when empty. */
export interface CustomFieldReading {
  field: CustomField;
  value: CustomFieldValue | null;
}

/** A value sent for one field, in its stored form; null empties the field, left out keeps it. */
export interface CustomFieldValueInput {
  fieldId: string;
  valueJson?: unknown;
}

export function createCustomFields({
  orm,
  transact,
  logger,
  employees,
  recordTypes,
  modules,
  processes,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  employees: Employees;
  /** The record types, those with a `customFields` part taking fields. */
  recordTypes: RecordTypeRegistry;
  /** Every module of the build, with fields or not. */
  modules: readonly DeclaringModule[];
  /** The record fields processes still read, which must stay active. */
  processes: { fieldsInUse(tx: Tx): Promise<{ processKey: string; fields: string[] }[]> };
}): CustomFields {
  const declared = parseDeclarations(modules, hostsOf(recordTypes));
  refuseUngrantableSensitive(declared, recordTypes);
  const records = createRecordHistoryReaderService(orm, recordTypes);
  // Served only once a load succeeded, so a refused start exposes none.
  let active: readonly CustomField[] = [];
  // Every field the instance stores, absent modules' and inactive ones too, for history; null
  // until a load succeeds.
  let known: readonly CustomField[] | null = null;
  const on = (fields: readonly CustomField[], recordType: RecordType) =>
    fields.filter((field) => field.recordType === recordType);
  const activeOn = (recordType: RecordType) => on(active, recordType);
  const readReadable = async (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => {
    const port = recordTypes[recordType]!.customFields!;
    if (port.readReadable) return port.readReadable(ctx, orm, ids);
    const readableIds = await records.filterReadable(ctx, recordType, ids);
    return readableIds.length > 0
      ? port.read(orm, readableIds)
      : new Map<string, CustomFieldValues>();
  };
  return {
    load: async () => {
      const stored = await transact(async (tx) => {
        const definitions = customFieldDefinitionRepository(tx);
        await definitions.lock();
        const before = await definitions.findAll();
        checkDefinitionChanges({
          declared,
          stored: before,
          moduleIds: modules.map(({ id }) => id),
          fieldsWithValues: await sensitiveFieldsWithValues(tx, recordTypes, before, declared),
        });
        // Process versions are read only when a known field would not be active after this load.
        if (
          [...before, ...declared].some(({ id }) => !declared.some((f) => f.id === id && f.active))
        ) {
          checkFieldsInUse({ declared, stored: before, uses: await processes.fieldsInUse(tx) });
        }
        await definitions.save(declared);
        return before;
      });
      known = [
        ...stored.filter(({ id }) => !declared.some((field) => field.id === id)),
        ...declared,
      ];
      active = declared.filter((field) => field.active);
      logger.info({ fieldIds: active.map(({ id }) => id) }, "Loaded custom fields");
    },
    addTo: (registry) =>
      Object.fromEntries(
        Object.entries(registry).map(([recordType, registration]) => [
          recordType,
          registration.customFields
            ? withCustomFields(
                registration,
                {
                  known: () => known && on(known, recordType as RecordType),
                  active: () => activeOn(recordType as RecordType),
                },
                employees,
              )
            : registration,
        ]),
      ),
    readableCustomFields: (_ctx, recordType, subjects) =>
      Promise.resolve(
        subjects === "none" || subjects.length === 0 ? [] : readableFields(activeOn(recordType)),
      ),
    readValues: async (ctx, recordType, ids) => {
      const fields = readableFields(activeOn(recordType));
      if (fields.length === 0) return new Map(ids.map((id) => [id, []]));
      const stored = await readReadable(ctx, recordType, ids);
      const people = await existingPeople(recordTypes, fields, [...stored.values()]);
      return new Map(
        [...stored].map(([id, values]) => [
          id,
          fields.map((field) => ({ field, value: shownValue(field, values[field.id], people) })),
        ]),
      );
    },
    change: async (_ctx, tx, { recordType, current, sent }) => {
      const fields = new Map(activeOn(recordType).map((field) => [field.id, field]));
      refuseUnwritable(fields, sent);
      const parsed = parseSent(fields, sent);
      const people = await peopleNamed(
        employees.trusted(tx),
        personIds(new Map([...parsed.values.keys()].map((id) => [id, fields.get(id)!])), [
          current,
          Object.fromEntries(parsed.values),
        ]),
      );
      refuseInvalid([...parsed.errors, ...missingPeople(fields, parsed.values, people)]);
      const values = withSent(current, parsed.values);
      return { values, changes: changesOf(fields, parsed.values, current, values, people) };
    },
  };
}

/** The GraphQL type each host's fields name in `on`, with its record type. */
function hostsOf(recordTypes: RecordTypeRegistry): CustomFieldHosts {
  return new Map(
    Object.entries(recordTypes).flatMap(([recordType, registration]) =>
      registration?.customFields ? [[registration.graphqlType, recordType as RecordType]] : [],
    ),
  );
}

/** Refuses a sensitive field on a record type with no permissions that could grant it, such as Task. */
function refuseUngrantableSensitive(
  fields: readonly CustomField[],
  recordTypes: RecordTypeRegistry,
): void {
  const field = fields.find(
    ({ sensitive, recordType }) => sensitive && !("permissions" in recordTypes[recordType]!),
  );
  if (field) {
    throw refusal(
      field.module,
      field.id,
      `is sensitive on ${field.on}, which grants no permissions`,
    );
  }
}

/** The stored sensitive fields declared ordinary now whose values some record or its history holds. */
async function sensitiveFieldsWithValues(
  tx: Tx,
  recordTypes: RecordTypeRegistry,
  stored: readonly CustomField[],
  declared: readonly CustomField[],
): Promise<Set<string>> {
  const held = new Set<string>();
  for (const field of stored) {
    const column = recordTypes[field.recordType]?.customFields?.column;
    const madeOrdinary = declared.some(({ id, sensitive }) => id === field.id && !sensitive);
    if (!field.sensitive || !madeOrdinary || !column) continue;
    const holds =
      (await customFieldDefinitionRepository(tx).holdsValues(column, field.id)) ||
      (await createRecordHistoryService().holdsValue(tx, field.recordType, historyField(field.id)));
    if (holds) held.add(field.id);
  }
  return held;
}

/**
 * The registration with its custom fields added when read, so they show only once a load
 * succeeded: each active ordinary field among the editable fields of a type whose records some
 * callers change, and every stored one in its
 * history, a person among the references and a sensitive one hidden; history waits for the load.
 */
function withCustomFields(
  registration: RecordTypeRegistration,
  fields: { known: () => readonly CustomField[] | null; active: () => readonly CustomField[] },
  employees: Employees,
): RecordTypeRegistration {
  const activeFields = fields.active;
  const merged = {
    ...registration,
    processes:
      registration.processes &&
      withProcessFields(
        registration.processes,
        registration.customFields!,
        activeFields,
        employees,
      ),
    get references(): Partial<Record<string, RecordType>> {
      const people = (fields.known() ?? []).filter(({ type }) => type === "person");
      return {
        ...registration.references,
        ...Object.fromEntries(people.map(({ id }) => [historyField(id), "employee"])),
      };
    },
    // shortcut: every sensitive field's history is hidden from everyone; named grants show it to some.
    hiddenFields: () => {
      const known = fields.known();
      // Which stored fields are sensitive is unknown until a load succeeds.
      if (!known) throw new ApplicationError("CONFLICT", HISTORY_NOT_READY);
      return new Set(known.flatMap(({ id, sensitive }) => (sensitive ? [historyField(id)] : [])));
    },
  };
  const customIds = () => readableFields(activeFields()).map(({ id }) => id);
  if (!("permissions" in registration)) {
    if (!registration.editableIds) return merged;
    return Object.defineProperty(merged, "editableFields", {
      enumerable: true,
      get: () => [...(registration.editableFields ?? []), ...customIds()],
    });
  }
  return Object.defineProperty(merged, "permissions", {
    enumerable: true,
    get: () => ({
      ...registration.permissions,
      editableFields: [...registration.permissions.editableFields, ...customIds()],
    }),
  });
}

const HISTORY_NOT_READY = "History is unavailable until the server is ready.";

// shortcut: a sensitive field is read and written by nobody; named grants open it to some.
function readableFields(fields: readonly CustomField[]): CustomField[] {
  return fields.filter(({ sensitive }) => !sensitive);
}

/** The employees that still exist among the people these values name. */
async function existingPeople(
  recordTypes: RecordTypeRegistry,
  fields: readonly CustomField[],
  values: readonly CustomFieldValues[],
): Promise<ReadonlySet<string>> {
  const people = fields.filter(({ type }) => type === "person");
  const ids = new Set(
    values.flatMap((stored) =>
      people.flatMap(({ id }) => (typeof stored[id] === "string" ? [stored[id]] : [])),
    ),
  );
  if (ids.size === 0) return new Set();
  return new Set((await recordTypes.employee!.loadRecords([...ids])).keys());
}

/** A stored value as readers get it: a person who is gone reads as empty. */
function shownValue(
  field: CustomField,
  value: CustomFieldValue | undefined,
  people: ReadonlySet<string>,
): CustomFieldValue | null {
  if (value === undefined) return null;
  return field.type === "person" && !people.has(value as string) ? null : value;
}

/** The employees with these ids, read only when there are any. */
async function peopleNamed(
  employees: ReturnType<Employees["trusted"]>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Employee>> {
  return ids.length > 0 ? employees.read(ids) : new Map();
}

function refuseUnwritable(
  fields: ReadonlyMap<string, CustomField>,
  sent: readonly CustomFieldValueInput[],
): void {
  const refused = sent.filter(({ fieldId }) => fields.get(fieldId)?.sensitive);
  if (refused.length > 0) {
    throw new ApplicationError(
      "FORBIDDEN",
      "You cannot change some of these fields.",
      refused.map(({ fieldId }) => ({ field: fieldId, code: "not_allowed" })),
    );
  }
}

function refuseInvalid(errors: readonly FieldError[]): void {
  if (errors.length > 0) throw invalidInput([...errors]);
}
