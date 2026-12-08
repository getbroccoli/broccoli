import { type FieldError, invalidInput, type Logger } from "@broccoli/sdk";
import type { CustomFieldValue, CustomFieldValues } from "@broccoli/sdk/customFields";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { Employee, Employees } from "@broccoli/sdk/employees";
import type { FieldChange, RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { RecordScope, SecurityContext } from "@broccoli/sdk/security";

import { createRecordHistoryReaderService, createRecordHistoryService } from "../../records";
import type { GrantableField } from "../../security";
import { customFieldDefinitionRepository } from "../db";
import { createCustomFieldVisibility } from "./customFieldVisibility";
import { withCustomFields } from "./withCustomFields";
import { offeredByDeclared } from "./withProcessFields";
import {
  type CustomField,
  type CustomFieldHosts,
  checkDefinitionChanges,
  checkFieldsInUse,
  changesOf,
  type DeclaringModule,
  type ProcessFieldUses,
  historyField,
  missingPeople,
  parseDeclarations,
  parseSent,
  personIds,
  refusal,
  unchangedSensitive,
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
  load: (signal?: AbortSignal) => Promise<void>;
  /** The ids of the record type's active sensitive fields, which "*" in a grant never reaches. */
  sensitiveFieldIds: (recordType: RecordType) => string[];
  /** The record type's active fields in position order, labels included, for the permission catalog. */
  activeFields: (recordType: RecordType) => readonly CustomField[];
  /** Every declared field as module grants may name it, for assembling the permission profiles. */
  grantableFields: () => GrantableField[];
  /**
   * The registry with each host's active fields among its editable fields, its person fields among
   * its references and its process employee fields, and its date fields among its process date
   * fields when it has date triggers.
   */
  addTo: (registry: RecordTypeRegistry) => RecordTypeRegistry;
  /**
   * The active fields of the record type the caller may read on every record of `subjects`, such as
   * their read scope, in position order: none for no subject; a sensitive field only through read
   * grants naming it that reach every subject, all of them for "all", or on the caller's own record
   * while nobody acts as them.
   */
  readableCustomFields: (
    ctx: SecurityContext,
    recordType: RecordType,
    subjects: RecordScope,
  ) => Promise<CustomField[]>;
  /**
   * Every active field the caller may read on each of these records, empty ones included, in
   * position order, by id, each record's subject decided as `readableCustomFields` does; one query
   * for the values, and one for the subjects when a sensitive field shows on some records only and
   * the record type cannot tell a subject from its id.
   */
  readValues: (
    ctx: SecurityContext,
    recordType: RecordType,
    ids: readonly string[],
  ) => Promise<Map<string, CustomFieldReading[]>>;
  /**
   * The record's values after the ones sent, the history changes they make, and the sensitive
   * fields sent unchanged, whose readers alone may read the update's reason. Refuses with
   * INVALID_INPUT, naming each field, an unknown or inactive field, a value of the wrong kind, an
   * unknown option and an unknown person; the host checks who may write them first, passing
   * `sensitiveFieldIds` to `requireWrite`.
   */
  change: (
    ctx: SecurityContext,
    tx: Tx,
    input: {
      recordType: RecordType;
      current: CustomFieldValues;
      sent: readonly CustomFieldValueInput[];
    },
  ) => Promise<{ values: CustomFieldValues; changes: FieldChange[]; reasonGuard: string[] }>;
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
  processes: { fieldsInUse(tx: Tx): Promise<ProcessFieldUses[]> };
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
    load: async (signal) => {
      signal?.throwIfAborted();
      const stored = await transact(async (tx) => {
        const definitions = customFieldDefinitionRepository(tx);
        await definitions.lock();
        signal?.throwIfAborted();
        const before = await definitions.findAll();
        // First, so a field a process uses is not refused with advice to make it inactive.
        checkFieldsInUse({
          declared,
          stored: before,
          offered: offeredByDeclared(recordTypes, declared),
          uses: await processes.fieldsInUse(tx),
        });
        checkDefinitionChanges({
          declared,
          stored: before,
          moduleIds: modules.map(({ id }) => id),
          fieldsWithValues: await sensitiveFieldsWithValues(tx, recordTypes, before, declared),
        });
        signal?.throwIfAborted();
        await definitions.save(declared);
        signal?.throwIfAborted();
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
    sensitiveFieldIds: (recordType) =>
      idsOf(activeOn(recordType).filter((field) => field.sensitive)),
    activeFields: (recordType) => activeOn(recordType),
    grantableFields: () =>
      declared.map(({ id, module, recordType, sensitive }) => {
        const registration = recordTypes[recordType];
        const object =
          registration && "permissions" in registration ? registration.permissions.object : null;
        return { id, module, object, sensitive };
      }),
    readableCustomFields: (ctx, recordType, subjects) =>
      visibility.readableAcross(ctx, recordTypes[recordType], activeOn(recordType), subjects),
    readValues: async (ctx, recordType, ids) => {
      const fields = activeOn(recordType);
      if (fields.length === 0) return new Map(ids.map((id) => [id, []]));
      const registration = recordTypes[recordType]!;
      const stored = await readReadable(ctx, recordType, ids);
      const existing = [...stored.keys()];
      // Stored values prove each record exists, so its subject may follow from its id alone.
      const known =
        "subjectOf" in registration && registration.subjectOf
          ? new Map(existing.map((id) => [id, registration.subjectOf!(id)]))
          : undefined;
      const readable = await visibility.readableOnEach(ctx, registration, fields, existing, known);
      const shown = [...stored].map(([id, values]) => ({ id, values, fields: readable.get(id)! }));
      const people = await existingPeople(recordTypes, shown);
      return new Map(
        shown.map(({ id, values, fields }) => [
          id,
          fields.map((field) => ({ field, value: shownValue(field, values[field.id], people) })),
        ]),
      );
    },
    change: async (_ctx, tx, { recordType, current, sent }) => {
      const fields = new Map(activeOn(recordType).map((field) => [field.id, field]));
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
      const changes = changesOf(fields, parsed.values, current, values, people);
      return { values, changes, reasonGuard: unchangedSensitive(fields, parsed.values, changes) };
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

const visibility = createCustomFieldVisibility();

function idsOf(fields: readonly CustomField[]): string[] {
  return fields.map(({ id }) => id);
}

/** The employees that still exist among the people these records' readable fields name; one read. */
async function existingPeople(
  recordTypes: RecordTypeRegistry,
  records: readonly { values: CustomFieldValues; fields: readonly CustomField[] }[],
): Promise<ReadonlySet<string>> {
  const ids = new Set(
    records.flatMap(({ values, fields }) =>
      fields.flatMap(({ id, type }) =>
        type === "person" && typeof values[id] === "string" ? [values[id]] : [],
      ),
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

function refuseInvalid(errors: readonly FieldError[]): void {
  if (errors.length > 0) throw invalidInput([...errors]);
}
