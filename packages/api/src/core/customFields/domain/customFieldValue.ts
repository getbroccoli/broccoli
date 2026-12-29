import { parseUuid } from "@getbroccoli/sdk";
import type { CustomFieldValue } from "@getbroccoli/sdk/customFields";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import type { CustomField } from "./customField";

/** The longest text a text field holds; longer belongs in a document, not a field. */
export const MAX_CUSTOM_TEXT_LENGTH = 1000;

/** A value sent for a field as it would be stored, null to empty the field, or why it is refused. */
export type ParsedValue = { value: CustomFieldValue | null } | { code: string; message?: string };

/**
 * Parses `valueJson` against the field's type: text one line of at most 1000 characters, a finite
 * number, a real `YYYY-MM-DD`, a boolean, an active option's id or an employee id. Whether that
 * employee exists is for the caller to check.
 */
export function parseCustomFieldValue(field: CustomField, valueJson: unknown): ParsedValue {
  if (valueJson === null || valueJson === undefined) return { value: null };
  switch (field.type) {
    case "text":
      return parseText(valueJson);
    case "number":
      return typeof valueJson === "number" && Number.isFinite(valueJson)
        ? { value: valueJson }
        : { code: "invalid" };
    case "date": {
      const date = typeof valueJson === "string" ? parseCalendarDate(valueJson) : undefined;
      return date ? { value: date } : { code: "invalid" };
    }
    case "boolean":
      return typeof valueJson === "boolean" ? { value: valueJson } : { code: "invalid" };
    case "choice":
      if (typeof valueJson !== "string") return { code: "invalid" };
      return field.options.some(({ id, active }) => id === valueJson && active)
        ? { value: valueJson }
        : { code: "not_found" };
    case "person": {
      if (typeof valueJson !== "string") return { code: "invalid" };
      const employeeId = parseUuid(valueJson);
      return employeeId ? { value: employeeId } : { code: "not_found" };
    }
  }
}

/** A value as history keeps it: a string, null when empty. */
export function historyText(value: CustomFieldValue | null | undefined): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** The label of a choice's option, inactive ones included; null for an option it no longer knows. */
export function optionLabel(field: CustomField, optionId: CustomFieldValue | null): string | null {
  return field.options.find(({ id }) => id === optionId)?.label ?? null;
}

function parseText(valueJson: unknown): ParsedValue {
  // A lone surrogate is no Unicode text, and Postgres refuses it in JSON.
  if (typeof valueJson !== "string" || /[\r\n\0]/.test(valueJson) || !valueJson.isWellFormed()) {
    return { code: "invalid" };
  }
  const text = valueJson.trim();
  if (text === "") return { code: "required" };
  if (text.length > MAX_CUSTOM_TEXT_LENGTH) {
    return { code: "too_long", message: `Use at most ${MAX_CUSTOM_TEXT_LENGTH} characters.` };
  }
  return { value: text };
}
