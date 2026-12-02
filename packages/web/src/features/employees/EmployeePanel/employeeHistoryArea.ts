import { registeredWebModules } from "@/lib/modules";

/**
 * The fields of a person's history lines that are about their employment terms, modules' among
 * them, such as each time off type's rules; a name ending in `*` covers every field it starts.
 */
export function employmentTermsFields(): string[] {
  return [
    "terms",
    "workingPattern",
    "workingWeek",
    ...registeredWebModules().flatMap(({ employeeHistory }) => employeeHistory?.fields ?? []),
  ];
}

/** Which part of a person's record a history line changes, from the fields it changes. */
export function historyAreaOf(fields: readonly string[]): "EMPLOYMENT_TERMS" | "DETAILS" {
  const termsFields = employmentTermsFields();
  return fields.some((field) => isOneOf(field, termsFields)) ? "EMPLOYMENT_TERMS" : "DETAILS";
}

function isOneOf(field: string, names: readonly string[]): boolean {
  return names.some((name) =>
    name.endsWith("*") ? field.startsWith(name.slice(0, -1)) : field === name,
  );
}
