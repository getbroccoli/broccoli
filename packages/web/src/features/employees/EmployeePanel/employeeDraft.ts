import type { CustomFieldType, EmployeeUpdateInput } from "@/__generated__/graphql";

/** The employee fields the panel shows and edits, in the order it lists them. */
export const EMPLOYEE_FIELD_KEYS = [
  "firstName",
  "lastName",
  "email",
  "jobTitle",
  "location",
  "department",
  "manager",
  "startDate",
  "endDate",
  "permissionProfiles",
] as const;

export type EmployeeFieldKey = (typeof EMPLOYEE_FIELD_KEYS)[number];

/** The fields `employees.update` changes; the permission profile has its own mutation. */
type UpdatedFieldKey = Exclude<EmployeeFieldKey, "permissionProfiles">;

/**
 * An employee's saved values by field key, custom fields by their id: the manager and location as
 * their ids, custom values as text; null is empty.
 */
export type EmployeeValues = Record<EmployeeFieldKey, string | null> &
  Partial<Record<string, string | null>>;

/**
 * The fields whose draft differs from the saved value, in saved order; an empty draft equals an
 * empty value, and permission profiles compare as a set.
 */
export function changedFields(saved: EmployeeValues, draft: Partial<EmployeeValues>): string[] {
  const comparable = (key: string, value: string | null | undefined) =>
    key === "permissionProfiles" && value ? value.split(",").sort().join(",") : value || null;
  return Object.keys(saved).filter(
    (key) => key in draft && comparable(key, draft[key]) !== comparable(key, saved[key]),
  );
}

/** The comma-separated profiles `value` holds, with `profile` added or removed; the others stay as they are. */
export function toggleProfile(value: string, profile: string, checked: boolean): string {
  const others = value.split(",").filter((held) => held !== profile);
  return (checked ? [...others, profile] : others).join(",");
}

/**
 * One `employees.update` for every changed field but the permission profiles, which save on their
 * own, an emptied one as null and the manager and location by id, the custom fields in their order
 * as values of their type, with the trimmed reason.
 */
export function toUpdateInput(
  id: string,
  saved: EmployeeValues,
  draft: Partial<EmployeeValues>,
  reason: string,
  customFields: readonly { id: string; type: CustomFieldType }[] = [],
): EmployeeUpdateInput {
  const changed = changedFields(saved, draft);
  const changes = Object.fromEntries(
    changed
      .filter((key): key is UpdatedFieldKey => UPDATED_FIELD_KEYS.includes(key))
      .map((key) => [inputKey(key), draft[key] || null]),
  );
  const fields = customFields
    .filter((field) => changed.includes(field.id))
    .map((field) => ({ fieldId: field.id, valueJson: valueJsonOf(field.type, draft[field.id]) }));
  const changeReason = reason.trim();
  return {
    id,
    ...changes,
    ...(fields.length > 0 && { fields }),
    ...(changeReason && { changeReason }),
  };
}

const UPDATED_FIELD_KEYS: readonly string[] = EMPLOYEE_FIELD_KEYS.filter(
  (key) => key !== "permissionProfiles",
);

/** A custom field's draft text as its type's value: a number and yes/no as JSON; text the server refuses stays text. */
export function valueJsonOf(type: CustomFieldType, text: string | null | undefined): unknown {
  if (!text?.trim()) return null;
  if (type === "NUMBER") return Number.isFinite(Number(text)) ? Number(text) : text;
  if (type === "BOOLEAN") return text === "true" ? true : text === "false" ? false : text;
  return text;
}

function inputKey(key: UpdatedFieldKey): keyof EmployeeUpdateInput {
  return key === "manager" || key === "location" || key === "department" ? INPUT_KEYS[key] : key;
}

/** The input name of each field the panel holds by id. */
export const INPUT_KEYS = {
  manager: "managerId",
  location: "locationId",
  department: "departmentId",
} as const;
