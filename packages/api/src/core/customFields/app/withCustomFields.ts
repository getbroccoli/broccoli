import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type {
  FieldDescription,
  PortRecord,
  RecordCustomFields,
  RecordPort,
  RecordType,
  RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext, Subject } from "@getbroccoli/sdk/security";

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
  orm: Orm,
  fields: { known: () => readonly CustomField[] | null; active: () => readonly CustomField[] },
  employees: Employees,
): RecordTypeRegistration {
  const activeFields = fields.active;
  const ordinaryFields = () => activeFields().filter((field) => !field.sensitive);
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
      const hiddenByType = await registration.hiddenFields?.(ctx, recordIds, subjects);
      return new Map(
        recordIds.map((id) => [
          id,
          new Set([
            ...(hiddenByType?.get(id) ?? []),
            ...sensitive
              .filter((field) => !readable.get(id)!.includes(field))
              .map((field) => historyField(field.id)),
          ]),
        ]),
      );
    },
  };
  if (registration.port && registration.customFields) {
    Object.defineProperty(merged, "port", {
      enumerable: true,
      value: withCustomFieldsPort(
        registration.port,
        registration.customFields,
        orm,
        ordinaryFields,
      ),
    });
  }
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

/**
 * The port with the type's ordinary custom fields among its fields and their values on each record
 * it lists or reads, and as the fields a filter or the order may name; fields stay a getter so a
 * Settings change shows with no restart.
 */
function withCustomFieldsPort<Port extends RecordPort>(
  port: Port,
  customFields: RecordCustomFields,
  orm: Orm,
  ordinaryFields: () => readonly CustomField[],
): Port {
  return {
    ...port,
    get fields() {
      return [...port.fields, ...ordinaryFields().map(descriptionOfField)];
    },
    list: async (ctx, args) => {
      const fields = ordinaryFields();
      const page = await port.list(ctx, {
        ...args,
        customFields: fields.map(descriptionOfField),
      });
      const nodes = await withCustomFieldValues(
        page.edges.map(({ node }) => node),
        fields,
        customFields,
        orm,
      );
      return { ...page, edges: page.edges.map((edge, i) => ({ ...edge, node: nodes[i]! })) };
    },
    read: async (ctx, ids) => {
      const found = await port.read(ctx, ids);
      const entries = [...found].filter(([key, record]) => key === record.id);
      const records = await withCustomFieldValues(
        entries.map(([, record]) => record),
        ordinaryFields(),
        customFields,
        orm,
      );
      return new Map(entries.map(([key], index) => [key, records[index]!]));
    },
  };
}

/** A served custom field as screens see it: filterable, and sortable unless it holds a person. */
function descriptionOfField(field: CustomField): FieldDescription {
  return {
    name: field.id,
    label: field.label,
    kind: field.type,
    ...(field.type === "choice" && {
      options: field.options.map(({ id, label }) => ({ id, label })),
    }),
    filterable: true,
    // A person's value is an employee id, which no reader knows the order of.
    sortable: field.type !== "person",
  };
}

/** The records with each field's stored value, null when empty, read once for all of them. */
async function withCustomFieldValues(
  records: readonly PortRecord[],
  fields: readonly CustomField[],
  customFields: RecordCustomFields,
  orm: Orm,
): Promise<PortRecord[]> {
  const ids = records.map(({ id }) => id);
  if (ids.length === 0 || fields.length === 0) return [...records];
  const stored = await customFields.read(orm, ids);
  return records.map((record) => ({
    ...record,
    values: {
      ...record.values,
      ...Object.fromEntries(fields.map(({ id }) => [id, stored.get(record.id)?.[id] ?? null])),
    },
  }));
}
