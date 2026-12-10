import { type FieldError, invalidInput, type Logger } from "@getbroccoli/sdk";
import type { CustomFieldValue, CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldChange,
  HistoryCause,
  RecordType,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { RecordScope, SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryReaderService, type RecordHistoryReaderService } from "../../records";
import type { GrantableField, ProfileGrantsChange } from "../../security";
import {
  createCustomFieldDefinitions,
  type CustomFieldDefinitions,
} from "./customFieldDefinitions";
import {
  createCustomFieldSettingsService,
  type CustomFieldSettingsService,
} from "./customFieldSettingsService";
import { createCustomFieldVisibility } from "./customFieldVisibility";
import { createRecordFieldWriteService } from "./recordFieldWriteService";
import { withCustomFields } from "./withCustomFields";
import {
  type CustomField,
  type CustomFieldHosts,
  changesOf,
  type DeclaringModule,
  type ProcessFieldUses,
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
  /** The stored definitions, which the start and Settings change one at a time. */
  definitions: CustomFieldDefinitions;
  /** The fields admins add in Settings, which change the definitions this instance serves. */
  settings: CustomFieldSettingsService;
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
  /**
   * Stores custom field values on one module record inside `tx`, checked as its port's update: the
   * field through `requireWrite` and the value through `change`, then the history line of each
   * change, with the cause given or a direct edit's. Refuses a field the record type does not serve
   * as ordinary and active as INVALID_INPUT.
   */
  setFields: (
    ctx: SecurityContext,
    tx: Tx,
    recordType: RecordType,
    recordId: string,
    values: Readonly<Record<string, unknown>>,
    cause?: HistoryCause,
  ) => Promise<void>;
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
  appendFieldNamesRemoved,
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
  /** Appends the history line of each profile whose grants lose a deleted field's name, in that transaction. */
  appendFieldNamesRemoved: (
    ctx: SecurityContext,
    tx: Tx,
    changes: readonly ProfileGrantsChange[],
  ) => Promise<void>;
}): CustomFields {
  const declared = parseDeclarations(modules, hostsOf(recordTypes));
  refuseUngrantableSensitive(declared, recordTypes);
  const records = createRecordHistoryReaderService(orm, recordTypes);
  const definitions = createCustomFieldDefinitions({
    declared,
    moduleIds: modules.map(({ id }) => id),
    recordTypes,
    processes,
    appendFieldNamesRemoved,
    transact,
  });
  const settings = createCustomFieldSettingsService({ definitions, logger });
  const change: CustomFields["change"] = (ctx, tx, input) =>
    changeValues(definitions, employees, ctx, tx, input);
  const fields = createRecordFieldWriteService({
    recordTypes,
    served: (recordType) => definitions.served(recordType),
    change,
  });
  return {
    load: async (signal) => {
      const served = await definitions.load(signal);
      logger.info({ fieldIds: served.map(({ id }) => id) }, "Loaded custom fields");
    },
    addTo: (registry) =>
      Object.fromEntries(
        Object.entries(registry).map(([recordType, registration]) => [
          recordType,
          registration.customFields
            ? withCustomFields(
                registration,
                orm,
                {
                  known: () => definitions.known(recordType as RecordType),
                  active: () => definitions.served(recordType as RecordType),
                },
                employees,
              )
            : registration,
        ]),
      ),
    sensitiveFieldIds: (recordType) =>
      idsOf(definitions.served(recordType).filter((field) => field.sensitive)),
    activeFields: (recordType) => definitions.served(recordType),
    grantableFields: () =>
      declared.map(({ id, module, recordType, sensitive }) => {
        const registration = recordTypes[recordType];
        const object =
          registration && "permissions" in registration ? registration.permissions.object : null;
        return { id, module, object, sensitive };
      }),
    readableCustomFields: (ctx, recordType, subjects) =>
      visibility.readableAcross(
        ctx,
        recordTypes[recordType],
        definitions.served(recordType),
        subjects,
      ),
    readValues: async (ctx, recordType, ids) => {
      const fields = definitions.served(recordType);
      if (fields.length === 0) return new Map(ids.map((id) => [id, []]));
      const registration = recordTypes[recordType]!;
      const stored = await readReadable({ orm, recordTypes, records }, ctx, recordType, ids);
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
    change,
    setFields: fields.setFields,
    definitions,
    settings,
  };
}

/** The stored values of these records the caller may read, through the record type's own rule when it has one. */
async function readReadable(
  {
    orm,
    recordTypes,
    records,
  }: {
    orm: Orm;
    recordTypes: RecordTypeRegistry;
    records: RecordHistoryReaderService;
  },
  ctx: SecurityContext,
  recordType: RecordType,
  ids: readonly string[],
): Promise<Map<string, CustomFieldValues>> {
  const port = recordTypes[recordType]!.customFields!;
  if (port.readReadable) return port.readReadable(ctx, orm, ids);
  const readableIds = await records.filterReadable(ctx, recordType, ids);
  return readableIds.length > 0 ? port.read(orm, readableIds) : new Map();
}

/** The values a change stores from the ones sent, the history changes they make and the sensitive fields kept unchanged. */
async function changeValues(
  definitions: CustomFieldDefinitions,
  employees: Employees,
  _ctx: SecurityContext,
  tx: Tx,
  {
    recordType,
    current,
    sent,
  }: {
    recordType: RecordType;
    current: CustomFieldValues;
    sent: readonly CustomFieldValueInput[];
  },
): Promise<{ values: CustomFieldValues; changes: FieldChange[]; reasonGuard: string[] }> {
  const fields = new Map(definitions.served(recordType).map((field) => [field.id, field]));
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
}

/** The names a declaration's `on` may give each host: its record type key, and its GraphQL type unless modules share it. */
function hostsOf(recordTypes: RecordTypeRegistry): CustomFieldHosts {
  return new Map<string, RecordType>(
    Object.entries(recordTypes).flatMap(([recordType, registration]) => {
      if (!registration?.customFields) return [];
      const host = recordType as RecordType;
      const key: [string, RecordType] = [recordType, host];
      return registration.graphqlType === RECORD_ROW
        ? [key]
        : [key, [registration.graphqlType, host]];
    }),
  );
}

/** The GraphQL type module records all share, which tells no two of them apart. */
const RECORD_ROW = "RecordRow";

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
