import { ApplicationError } from "@broccoli/sdk";
import type { Employees } from "@broccoli/sdk/employees";
import type { RecordType, RecordTypeRegistration } from "@broccoli/sdk/records";
import type { SecurityContext, Subject } from "@broccoli/sdk/security";

import { type CustomField, historyField } from "../domain";
import { createCustomFieldVisibility } from "./customFieldVisibility";
import { withProcessFields } from "./withProcessFields";

/**
 * The registration with its custom fields added when read, so they show only once a load
 * succeeded: each active field among the editable fields of a type whose records some callers
 * change, a sensitive one apart, and every stored one in its history, a person among the
 * references and a sensitive one hidden from those who may not read it on that record; history
 * waits for the load.
 */
export function withCustomFields(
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
    hiddenFields: async (
      ctx: SecurityContext,
      recordIds: readonly string[],
      subjects?: ReadonlyMap<string, Subject>,
    ) => {
      const known = fields.known();
      // Which stored fields are sensitive is unknown until a load succeeds.
      if (!known) throw new ApplicationError("CONFLICT", HISTORY_NOT_READY);
      const sensitive = known.filter((field) => field.sensitive);
      const readable = await visibility.readableOnEach(
        ctx,
        registration,
        sensitive,
        recordIds,
        subjects,
      );
      return new Map(
        recordIds.map((id) => [
          id,
          new Set(
            sensitive
              .filter((field) => !readable.get(id)!.includes(field))
              .map((field) => historyField(field.id)),
          ),
        ]),
      );
    },
  };
  const ofKind = (sensitive: boolean) =>
    activeFields().flatMap((field) => (field.sensitive === sensitive ? [field.id] : []));
  if (!("permissions" in registration)) {
    if (!registration.editableIds) return merged;
    return Object.defineProperty(merged, "editableFields", {
      enumerable: true,
      get: () => [...(registration.editableFields ?? []), ...ofKind(false)],
    });
  }
  return Object.defineProperty(merged, "permissions", {
    enumerable: true,
    get: () => ({
      ...registration.permissions,
      editableFields: [...registration.permissions.editableFields, ...ofKind(false)],
      sensitiveFields: ofKind(true),
    }),
  });
}

const HISTORY_NOT_READY = "History is unavailable until the server is ready.";

const visibility = createCustomFieldVisibility();
