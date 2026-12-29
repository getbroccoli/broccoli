import {
  recordPropertyValues,
  recordValueOf,
  type RecordType,
  type RecordTypeRegistration,
  type RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import {
  AGENT_WRITE_SCOPE,
  isInRecordScope,
  isWritableField,
  type RecordScope,
  type RecordValue,
  type SecurityContext,
  type Subject,
  type WritableFields,
} from "@getbroccoli/sdk/security";
import { ApplicationError } from "@getbroccoli/sdk";

import { editableFieldsOf, effectiveValue, registrationOf } from "../domain";

/** What the caller may do to one record. */
export type RecordValueAccess = {
  canUpdate: boolean;
  canDelete: boolean;
  canSetColour?: boolean;
  editableFields: string[];
};

export const NO_ACCESS: RecordValueAccess = {
  canUpdate: false,
  canDelete: false,
  editableFields: [],
};

type ScopedRegistration = Extract<RecordTypeRegistration, { permissions: unknown }>;
type OwnRegistration = Extract<RecordTypeRegistration, { readableIds: unknown }>;

/** Reads what the caller may do to each of a type's records, by id. */
export function createReadAccess(
  registry: RecordTypeRegistry,
): (
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
) => Promise<Map<string, RecordValueAccess>> {
  return async (ctx, recordType, recordIds) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) {
      throw new ApplicationError("FORBIDDEN", "You cannot read this history.");
    }
    const granted =
      "readableIds" in registration
        ? await ownAccess(ctx, registration, recordIds)
        : await scopedAccess(ctx, registration, recordIds);
    const hasFields = editableFieldsOf(registration).length > 0;
    if (hasFields && !registration.colour) return granted;
    // An update grant lets people colour a record even when it has no editable fields.
    const mayWrite = ctx.agentConnection?.scopes.has(AGENT_WRITE_SCOPE) ?? true;
    return new Map(
      [...granted].map(([id, access]) => [
        id,
        {
          ...access,
          canUpdate: hasFields && access.canUpdate,
          ...(registration.colour && { canSetColour: mayWrite && access.canUpdate }),
        },
      ]),
    );
  };
}

/**
 * Reads whether the caller may update each of a type's records, by id. Unlike `readAccess` it also
 * holds for a type with no editable field, whose records still take labels and a colour.
 */
export function createReadMayUpdate(
  registry: RecordTypeRegistry,
): (
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
) => Promise<Map<string, boolean>> {
  return async (ctx, recordType, recordIds) => {
    const registration = registrationOf(registry, recordType);
    if (!registration) return new Map();
    if ("readableIds" in registration) {
      const editable = await registration.editableIds?.(ctx, recordIds);
      return new Map(recordIds.map((id) => [id, editable?.has(id) ?? false]));
    }
    const granted = await scopedAccess(ctx, registration, recordIds);
    return new Map([...granted].map(([id, { canUpdate }]) => [id, canUpdate]));
  };
}

/** Reads the fields of each of a type's records the caller may not read, by id; none hidden is left out. */
export function createReadHiddenFields(
  registry: RecordTypeRegistry,
): (
  ctx: SecurityContext,
  recordType: RecordType,
  recordIds: readonly string[],
) => Promise<Map<string, ReadonlySet<string>>> {
  return async (ctx, recordType, recordIds) =>
    (await registrationOf(registry, recordType)?.hiddenFields?.(ctx, recordIds)) ?? new Map();
}

async function ownAccess(
  ctx: SecurityContext,
  registration: OwnRegistration,
  recordIds: readonly string[],
): Promise<Map<string, RecordValueAccess>> {
  const editableFields = [...(registration.editableFields ?? [])];
  const editable =
    (editableFields.length > 0 || registration.colour) && registration.editableIds
      ? await registration.editableIds(ctx, recordIds)
      : new Set<string>();
  const deletable = registration.deletableIds
    ? await registration.deletableIds(ctx, recordIds)
    : new Set<string>();
  return new Map(
    recordIds.map((id) => [id, ownAccessOf(editable.has(id), deletable.has(id), editableFields)]),
  );
}

async function scopedAccess(
  ctx: SecurityContext,
  registration: ScopedRegistration,
  recordIds: readonly string[],
): Promise<Map<string, RecordValueAccess>> {
  const { object, editableFields, sensitiveFields = [] } = registration.permissions;
  const { property } = registration;
  if (!property) {
    const subjects = await registration.subjectsOf(recordIds);
    return plainScopedAccess(ctx, object, editableFields, sensitiveFields, recordIds, subjects);
  }
  const canonical = recordIds.filter((id) => registration.canonicalId(id) === id);
  const [registered, rows] = await Promise.all([
    recordPropertyValues(property),
    property.readRecords(canonical),
  ]);
  const subjects = new Map<string, Subject>();
  const groups = new Map<string, { record: RecordValue; ids: string[] }>();
  for (const [id, row] of rows) {
    subjects.set(id, row.subject ?? "public");
    const record = recordValueOf(property, registered, effectiveValue(row));
    const key = record.unregistered ? "unregistered" : `${record.sensitive}:${record.value}`;
    const group = groups.get(key) ?? { record, ids: [] };
    group.ids.push(id);
    groups.set(key, group);
  }
  const access = new Map<string, RecordValueAccess>(recordIds.map((id) => [id, NO_ACCESS]));
  for (const { record, ids } of groups.values()) {
    for (const [id, entry] of await groupAccess(
      ctx,
      registration.permissions,
      ids,
      subjects,
      record,
    )) {
      access.set(id, entry);
    }
  }
  return access;
}

async function plainScopedAccess(
  ctx: SecurityContext,
  object: ScopedRegistration["permissions"]["object"],
  editableFields: readonly string[],
  sensitiveFields: readonly string[],
  recordIds: readonly string[],
  subjects: ReadonlyMap<string, Subject>,
): Promise<Map<string, RecordValueAccess>> {
  const access = await ctx.recordAccess(object, [...new Set(subjects.values())]);
  const sensitiveScopes = await Promise.all(
    sensitiveFields.map((field) => ctx.sensitiveFieldScope(object, "update", field)),
  );
  return new Map(
    recordIds.map((id) => {
      const subject = subjects.get(id);
      return [
        id,
        accessOf(
          subject === undefined ? undefined : access.get(subject),
          subject,
          sensitiveScopes,
          editableFields,
          sensitiveFields,
        ),
      ];
    }),
  );
}

async function groupAccess(
  ctx: SecurityContext,
  {
    object,
    editableFields,
    sensitiveFields = [],
    updateFieldsByAction,
  }: ScopedRegistration["permissions"],
  ids: readonly string[],
  subjects: ReadonlyMap<string, Subject>,
  record: RecordValue,
): Promise<Map<string, RecordValueAccess>> {
  const groupSubjects = [
    ...new Set(
      ids.flatMap((id) => {
        const subject = subjects.get(id);
        return subject === undefined ? [] : [subject];
      }),
    ),
  ];
  const found =
    groupSubjects.length > 0
      ? await ctx.recordAccess(object, groupSubjects, record)
      : new Map<Subject, never>();
  const sensitiveScopes = await Promise.all(
    sensitiveFields.map((field) => ctx.sensitiveFieldScope(object, "update", field, record)),
  );
  return new Map(
    ids.map((id) => {
      const subject = subjects.get(id);
      return [
        id,
        accessOf(
          subject === undefined ? undefined : found.get(subject),
          subject,
          sensitiveScopes,
          editableFields,
          sensitiveFields,
          updateFieldsByAction,
        ),
      ];
    }),
  );
}

/** What the caller may do to one record, from the grants reaching its subject and value. */
function accessOf(
  found: { canUpdate: boolean; canDelete: boolean; writableFields: WritableFields } | undefined,
  subject: Subject | undefined,
  sensitiveScopes: readonly RecordScope[],
  editableFields: readonly string[],
  sensitiveFields: readonly string[],
  updateFieldsByAction = false,
): RecordValueAccess {
  if (!found || subject === undefined) return NO_ACCESS;
  const { canUpdate, canDelete, writableFields } = found;
  // "*" never reaches a sensitive field: only grants naming it do.
  const sensitive = sensitiveFields.filter((_, index) =>
    isInRecordScope(sensitiveScopes[index]!, subject),
  );
  return {
    canUpdate,
    canDelete,
    editableFields: [
      ...editableFields.filter(
        (field) => (updateFieldsByAction && canUpdate) || isWritableField(writableFields, field),
      ),
      ...sensitive,
    ],
  };
}

/** What a caller with its own reading rule may do to a record; no change worth naming is no access. */
function ownAccessOf(
  canUpdate: boolean,
  canDelete: boolean,
  editableFields: readonly string[],
): RecordValueAccess {
  if (!canUpdate && !canDelete) return NO_ACCESS;
  return { canUpdate, canDelete, editableFields: canUpdate ? [...editableFields] : [] };
}
