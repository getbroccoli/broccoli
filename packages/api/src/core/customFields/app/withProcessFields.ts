import type { Employees } from "@broccoli/sdk/employees";
import type {
  RecordCustomFields,
  RecordProcessCapabilities,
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
      const builtIn = capabilities.dateFields ?? [];
      return capabilities.findByDateBetween ? [...builtIn, ...idsOf("date")] : builtIn;
    },
    get employeeFields() {
      return [...(capabilities.employeeFields ?? []), ...idsOf("person")];
    },
    async readEmployees(tx, id) {
      const builtIn = capabilities.readEmployees ? await capabilities.readEmployees(tx, id) : {};
      const people = idsOf("person");
      if (builtIn === null || people.length === 0) return builtIn;
      const values = (await customFields.read(tx, [id])).get(id);
      if (!values) return null;
      const valueOf = (field: string) => {
        const value = values[field];
        return typeof value === "string" ? value : null;
      };
      const named = people.flatMap((field) => valueOf(field) ?? []);
      const found = named.length > 0 ? await employees.trusted(tx).read(named) : new Map();
      // A person who is gone reads as empty, so the step falls back.
      const current = people.map((field): [string, string | null] => {
        const value = valueOf(field);
        return [field, value && found.has(value) ? value : null];
      });
      return { ...builtIn, ...Object.fromEntries(current) };
    },
  };
}

/** The date and employee fields hosts give processes themselves, before any custom field. */
export function processFieldsOf(recordTypes: RecordTypeRegistry): Set<string> {
  return new Set(
    Object.values(recordTypes).flatMap((registration) => [
      ...(registration?.processes?.dateFields ?? []),
      ...(registration?.processes?.employeeFields ?? []),
    ]),
  );
}
