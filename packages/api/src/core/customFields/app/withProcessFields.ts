import type { Employees } from "@broccoli/sdk/employees";
import type {
  RecordCustomFields,
  RecordProcessCapabilities,
  RecordType,
  RecordTypeRegistry,
} from "@broccoli/sdk/records";

import type { CustomField } from "../domain";

/**
 * A host's process capabilities with its active person fields as employee fields, and its active
 * date fields as date fields when it has date triggers; Task has none. Read when used, after a load.
 */
export function withProcessFields(
  capabilities: RecordProcessCapabilities,
  customFields: RecordCustomFields,
  active: () => readonly CustomField[],
  employees: Employees,
): RecordProcessCapabilities {
  const idsOf = (type: CustomField["type"]) =>
    active().flatMap((field) => (field.type === type ? [field.id] : []));
  return {
    ...capabilities,
    get dateFields() {
      return processFieldsOf(capabilities, active()).dateFields;
    },
    get employeeFields() {
      return processFieldsOf(capabilities, active()).employeeFields;
    },
    async readEmployees(tx, id, fields) {
      const builtIn = capabilities.readEmployees
        ? await capabilities.readEmployees(tx, id, fields)
        : {};
      const people = idsOf("person").filter((field) => !fields || fields.includes(field));
      if (builtIn === null || people.length === 0) return builtIn;
      const values = (await customFields.read(tx, [id])).get(id);
      if (!values) return null;
      const valueOf = (field: string) => {
        const value = values[field];
        return typeof value === "string" ? value : null;
      };
      const named = people.flatMap((field) => valueOf(field) ?? []);
      // Locked, so someone deleted meanwhile reads as gone rather than failing the task insert.
      const found = new Set(named.length > 0 ? await employees.trusted(tx).lock(named) : []);
      // A person who is gone reads as empty, so the step falls back.
      const current = people.map((field): [string, string | null] => {
        const value = valueOf(field);
        return [field, value && found.has(value) ? value : null];
      });
      return { ...builtIn, ...Object.fromEntries(current) };
    },
  };
}

/** The date and employee fields processes may name on a host with these active custom fields. */
export function processFieldsOf(
  capabilities: RecordProcessCapabilities,
  active: readonly CustomField[],
): { dateFields: string[]; employeeFields: string[] } {
  const idsOf = (type: CustomField["type"]) =>
    active.flatMap((field) => (field.type === type ? [field.id] : []));
  return {
    // Only a host with date triggers starts processes on its custom dates; Task has none.
    dateFields: [
      ...(capabilities.dateFields ?? []),
      ...(capabilities.findByDateBetween ? idsOf("date") : []),
    ],
    employeeFields: [...(capabilities.employeeFields ?? []), ...idsOf("person")],
  };
}

/** The fields each record type would offer processes with these declarations, active ones only. */
export function offeredByDeclared(
  recordTypes: RecordTypeRegistry,
  declared: readonly CustomField[],
) {
  return (recordType: string) => {
    const capabilities = recordTypes[recordType as RecordType]?.processes;
    const active = declared.filter((field) => field.active && field.recordType === recordType);
    return capabilities && processFieldsOf(capabilities, active);
  };
}
