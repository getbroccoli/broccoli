import type {
  RecordProperty,
  RecordPropertyValue,
  RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import {
  type Grant,
  PERMISSION_PROFILES,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import { signedIn } from "./signedIn";

/** Record types used only by core history tests. */
declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    example: true;
    other_example: true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    example: true;
  }
}

export const EXAMPLE_RECORD = {
  recordId: "example-1",
  changes: [{ field: "title", oldValue: null, newValue: "First" }],
};
export const EXAMPLE_REGISTRATION: RecordTypeRegistration = {
  graphqlType: "Example",
  permissions: { object: "example", editableFields: ["title"] },
  canonicalId: (recordId) => recordId.toLowerCase(),
  loadRecords: () => Promise.resolve(new Map()),
  subjectsOf: () => Promise.resolve(new Map()),
};

/** An example record readable only while its id is in the type's own allowlist. */
export const READABLE_EXAMPLE_REGISTRATION: RecordTypeRegistration = {
  graphqlType: "Example",
  canonicalId: (recordId) => recordId.toLowerCase(),
  loadRecords: () => Promise.resolve(new Map()),
  readableIds: (_ctx, ids) =>
    Promise.resolve(new Set(ids.filter((id) => id === EXAMPLE_RECORD.recordId))),
};

/** Whether an example record is shared: an unshared one is sensitive, a shared one ordinary. */
export const EXAMPLE_SHARED_VALUES: readonly RecordPropertyValue[] = [
  { value: "false", label: "Unshared", sensitive: true },
  { value: "true", label: "Shared", sensitive: false },
];

/**
 * Example records whose `shared` property reads from `values`, which a test changes to change a
 * record's value, and whose subjects are in `subjects`; a record in neither is gone.
 */
export function sharedExampleRegistration(
  values: Map<string, string>,
  subjects: ReadonlyMap<string, Subject>,
): Extract<RecordTypeRegistration, { permissions: unknown }> & { property: RecordProperty } {
  return {
    graphqlType: "Example",
    permissions: { object: "example", editableFields: ["title", "notes"] },
    canonicalId: (recordId) => recordId,
    loadRecords: (ids) =>
      Promise.resolve(new Map(knownOf(subjects, ids).map(([id]) => [id, { id, title: id }]))),
    subjectsOf: (ids) => Promise.resolve(new Map(knownOf(subjects, ids))),
    attachments: true,
    labels: true,
    property: {
      name: "shared",
      values: EXAMPLE_SHARED_VALUES,
      readRecords: (ids) =>
        Promise.resolve(
          new Map(
            ids
              .filter((id) => subjects.has(id) || values.has(id))
              .map((id) => [
                id,
                {
                  subject: subjects.get(id) ?? null,
                  value: values.get(id) ?? null,
                  record: { id, title: id },
                },
              ]),
          ),
        ),
      // In-memory records have no table to list.
      expression: sql`null`,
    },
  };
}

/** The owner using their own identity, holding only these grants. */
export function ownerWith(orm: Orm, grants: readonly Grant[]): SecurityContext {
  return signedIn(orm, {
    employeeId: null,
    profiles: ["OWNER"],
    definitions: { ...PERMISSION_PROFILES, OWNER: { builtIn: true, grants, operations: [] } },
  });
}

function knownOf<T>(byId: ReadonlyMap<string, T>, ids: readonly string[]): [string, T][] {
  return ids.flatMap((id) => (byId.has(id) ? [[id, byId.get(id)!] as [string, T]] : []));
}
