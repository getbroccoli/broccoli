import { ApplicationError } from "@broccoli/sdk";
import type { Employees } from "@broccoli/sdk/employees";
import type { RecordType, RecordTypeRegistration } from "@broccoli/sdk/records";

import { type CustomField, historyField } from "../domain";
import { withProcessFields } from "./withProcessFields";

/**
 * The registration with its custom fields added when read, so they show only once a load
 * succeeded: each active ordinary field among the editable fields of a type whose records some
 * callers change, and every stored one in its
 * history, a person among the references and a sensitive one hidden; history waits for the load.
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
export function readableFields(fields: readonly CustomField[]): CustomField[] {
  return fields.filter(({ sensitive }) => !sensitive);
}
