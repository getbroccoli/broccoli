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
import type { SecurityContext } from "@broccoli/sdk/security";

import { createRecordHistoryReaderService, createRecordHistoryService } from "../../records";
import { customFieldDefinitionRepository } from "../db";
import {
  type CustomField,
  type CustomFieldHosts,
  checkDefinitionChanges,
  changesOf,
  type DeclaringModule,
  parseCustomFieldValue,
  parseDeclarations,
  personIds,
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
  /** The registry with each host's active fields among its editable fields and its person fields among its references. */
  addTo: (registry: RecordTypeRegistry) => RecordTypeRegistry;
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

/** A value sent for one field, in its stored form; null or left out empties the field. */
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
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  employees: Employees;
  /** The record types, those with a `customFields` part taking fields. */
  recordTypes: RecordTypeRegistry;
  /** Every module of the build, with fields or not. */
  modules: readonly DeclaringModule[];
}): CustomFields {
  const declared = parseDeclarations(modules, hostsOf(recordTypes));
  const records = createRecordHistoryReaderService(orm, recordTypes);
  // Served only once a load succeeded, so a refused start exposes none.
  let active: readonly CustomField[] = [];
  // Every field the instance stores, absent modules' and inactive ones too, for history; null
  // until a load succeeds.
  let known: readonly CustomField[] | null = null;
  const on = (fields: readonly CustomField[], recordType: RecordType) =>
    fields.filter((field) => field.recordType === recordType);
  const activeOn = (recordType: RecordType) => on(active, recordType);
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
            ? withCustomFields(registration, {
                known: () => known && on(known, recordType as RecordType),
                active: () => activeOn(recordType as RecordType),
              })
            : registration,
        ]),
      ),
    readValues: async (ctx, recordType, ids) => {
      const fields = readableFields(activeOn(recordType));
      const readableIds = await records.filterReadable(ctx, recordType, ids);
      if (fields.length === 0) return new Map(readableIds.map((id) => [id, []]));
      const stored = await recordTypes[recordType]!.customFields!.read(orm, readableIds);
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
      const people = await employees
        .trusted(tx)
        .read(personIds(fields, [current, Object.fromEntries(parsed.values)]));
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
      (await createRecordHistoryService().holdsValue(tx, field.recordType, field.id));
    if (holds) held.add(field.id);
  }
  return held;
}

/**
 * The registration with its custom fields added when read, so they show only once a load
 * succeeded: each active ordinary field among the editable fields, and every stored one in its
 * history, a person among the references and a sensitive one hidden; history waits for the load.
 */
function withCustomFields(
  registration: RecordTypeRegistration,
  fields: { known: () => readonly CustomField[] | null; active: () => readonly CustomField[] },
): RecordTypeRegistration {
  const activeFields = fields.active;
  const merged = {
    ...registration,
    get references(): Partial<Record<string, RecordType>> {
      const people = (fields.known() ?? []).filter(({ type }) => type === "person");
      return {
        ...registration.references,
        ...Object.fromEntries(people.map(({ id }) => [id, "employee"])),
      };
    },
    // shortcut: every sensitive field's history is hidden from everyone; named grants show it to some.
    hiddenFields: () => {
      const known = fields.known();
      // Which stored fields are sensitive is unknown until a load succeeds.
      if (!known) throw new ApplicationError("CONFLICT", HISTORY_NOT_READY);
      return new Set(known.flatMap(({ id, sensitive }) => (sensitive ? [id] : [])));
    },
  };
  if (!("permissions" in registration)) return merged;
  return Object.defineProperty(merged, "permissions", {
    enumerable: true,
    get: () => ({
      ...registration.permissions,
      editableFields: [
        ...registration.permissions.editableFields,
        ...readableFields(activeFields()).map(({ id }) => id),
      ],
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

/** The values sent by field, each parsed against its field, and why each refused one is. */
function parseSent(
  fields: ReadonlyMap<string, CustomField>,
  sent: readonly CustomFieldValueInput[],
): { values: Map<string, CustomFieldValue | null>; errors: FieldError[] } {
  const values = new Map<string, CustomFieldValue | null>();
  const errors: FieldError[] = [];
  const refuse = (field: string, code: string) => {
    if (!errors.some((error) => error.field === field)) errors.push({ field, code });
  };
  for (const { fieldId, valueJson } of sent) {
    const field = fields.get(fieldId);
    if (!field) {
      refuse(fieldId, "unknown");
    } else if (values.has(fieldId)) {
      refuse(fieldId, "invalid");
    } else {
      const parsed = parseCustomFieldValue(field, valueJson);
      if ("code" in parsed) refuse(fieldId, parsed.code);
      else values.set(fieldId, parsed.value);
    }
  }
  return { values, errors };
}

function missingPeople(
  fields: ReadonlyMap<string, CustomField>,
  values: ReadonlyMap<string, CustomFieldValue | null>,
  people: ReadonlyMap<string, Employee>,
): FieldError[] {
  return [...values].flatMap(([fieldId, value]) =>
    fields.get(fieldId)!.type === "person" && value !== null && !people.has(value as string)
      ? [{ field: fieldId, code: "not_found" }]
      : [],
  );
}

function refuseInvalid(errors: readonly FieldError[]): void {
  if (errors.length > 0) throw invalidInput([...errors]);
}
