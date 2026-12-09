import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  type RecordScope,
  type SecurityContext,
  type Subject,
} from "@getbroccoli/sdk/security";

import type { CustomField } from "../domain";

/**
 * Who reads which custom fields: an ordinary field whoever reads its record, a sensitive one only
 * through read grants naming it, or on the caller's own record while nobody acts as them. One rule
 * for values, history and lists.
 */
export interface CustomFieldVisibility {
  /**
   * The fields among these the caller reads on every record of `subjects`, in their order: none
   * for no subject, and a sensitive one across "all" only through a grant on `all`.
   */
  readableAcross: (
    ctx: SecurityContext,
    registration: RecordTypeRegistration | undefined,
    fields: readonly CustomField[],
    subjects: RecordScope,
  ) => Promise<CustomField[]>;
  /**
   * The fields among these the caller reads on each record, by id, deciding by each record's
   * subject as `readableAcross` does; reads the subjects only when a field hidden somewhere may
   * show elsewhere and `known` lacks them, and a record that is gone shows only what shows on every
   * record.
   */
  readableOnEach: (
    ctx: SecurityContext,
    registration: RecordTypeRegistration,
    fields: readonly CustomField[],
    recordIds: readonly string[],
    known?: ReadonlyMap<string, Subject>,
  ) => Promise<Map<string, CustomField[]>>;
}

export function createCustomFieldVisibility(): CustomFieldVisibility {
  const readableAcross: CustomFieldVisibility["readableAcross"] = async (
    ctx,
    registration,
    fields,
    subjects,
  ) => {
    if (subjects === "none" || (subjects !== "all" && subjects.length === 0)) return [];
    const readable = await Promise.all(
      fields.map(
        async (field) =>
          !field.sensitive || (await readsSensitive(ctx, registration, field, subjects)),
      ),
    );
    return fields.filter((_, index) => readable[index]);
  };
  return {
    readableAcross,
    readableOnEach: async (ctx, registration, fields, recordIds, known) => {
      const everywhere = await readableAcross(ctx, registration, fields, "all");
      const hidden = fields.filter((field) => !everywhere.includes(field));
      if (!("subjectsOf" in registration) || !(await showsOnSome(ctx, registration, hidden))) {
        return new Map(recordIds.map((id) => [id, everywhere]));
      }
      const subjects = known ?? (await registration.subjectsOf(recordIds));
      const bySubject = new Map<Subject, CustomField[]>();
      for (const subject of new Set(subjects.values())) {
        bySubject.set(subject, await readableAcross(ctx, registration, fields, [subject]));
      }
      return new Map(
        recordIds.map((id) => {
          const subject = subjects.get(id);
          return [id, (subject !== undefined && bySubject.get(subject)) || everywhere];
        }),
      );
    },
  };
}

/** Whether the caller reads the sensitive field on every record of these subjects. */
async function readsSensitive(
  ctx: SecurityContext,
  registration: RecordTypeRegistration | undefined,
  field: CustomField,
  subjects: "all" | readonly Subject[],
): Promise<boolean> {
  // A record type without a permission object has no grant that could name the field.
  if (!registration || !("permissions" in registration)) return false;
  const scope = await ctx.sensitiveFieldScope(registration.permissions.object, "read", field.id);
  if (subjects === "all") return scope === "all";
  return subjects.every((subject) => isInRecordScope(scope, subject) || isOwn(ctx, subject));
}

/** The caller's own record, which they read in full, unless someone is acting as them. */
function isOwn(ctx: SecurityContext, subject: Subject): boolean {
  return ctx.actor === null && ctx.user?.employeeId === subject;
}

/** Whether any of these hidden sensitive fields may show on some record: the caller's own, or one a named grant reaches. */
async function showsOnSome(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  hidden: readonly CustomField[],
): Promise<boolean> {
  if (hidden.length === 0 || !("permissions" in registration)) return false;
  if (ctx.actor === null && ctx.user?.employeeId) return true;
  const { object } = registration.permissions;
  const scopes = await Promise.all(
    hidden.map((field) => ctx.sensitiveFieldScope(object, "read", field.id)),
  );
  // A read scope lists "public" whenever it is held, which no employee record is.
  return scopes.some(
    (scope) =>
      scope === "all" || (scope !== "none" && scope.some((subject) => subject !== "public")),
  );
}
