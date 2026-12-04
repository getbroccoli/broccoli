import { formatCalendarDate } from "@broccoli/web-sdk/format";

import type { EmployeePanel_EmployeeFragment } from "@/__generated__/graphql";
import type { RecordField } from "@/features/records";
import { t } from "@/i18n";

import { AnyEmployeePicker } from "../EmployeePicker";

/** A custom field as the panel reads it. */
export type CustomField = EmployeePanel_EmployeeFragment["fields"][number]["field"];

/**
 * The person's custom fields as the panel and its history show them, in position order. A choice
 * offers only its active options; a held inactive one still shows by its label.
 */
export function customRecordFields(fields: readonly CustomField[]): RecordField[] {
  return fields.map((field) => ({
    key: field.id,
    label: field.label,
    section: t("people.panel.section.custom"),
    ...editing(field),
  }));
}

/** The person's custom values by field id, as the text the panel edits; null is empty. */
export function customValues(
  readings: EmployeePanel_EmployeeFragment["fields"],
): Record<string, string | null> {
  return Object.fromEntries(
    readings.map(({ field, valueJson }) => [
      field.id,
      valueJson === null || valueJson === undefined
        ? null
        : String(valueJson as string | number | boolean),
    ]),
  );
}

function editing(field: CustomField): Pick<RecordField, "editor" | "format" | "options"> {
  switch (field.type) {
    case "DATE":
      return { editor: "date", format: (value) => formatCalendarDate(value) ?? value };
    case "BOOLEAN":
      return optionsOf(YES_NO, YES_NO);
    case "CHOICE": {
      const labelled = ({ id, label }: CustomField["options"][number]) => ({ value: id, label });
      const active = field.options.filter((option) => option.active);
      return optionsOf(active.map(labelled), field.options.map(labelled));
    }
    case "PERSON":
      // History shows the name stored with the id; the panel looks the id up itself.
      return { editor: AnyEmployeePicker, format: (id) => id };
    default:
      return { editor: "text", format: (value) => value };
  }
}

function optionsOf(
  offered: RecordField["options"],
  known: NonNullable<RecordField["options"]>,
): Pick<RecordField, "editor" | "format" | "options"> {
  return {
    editor: "options",
    options: offered,
    format: (value) => known.find((option) => option.value === value)?.label ?? value,
  };
}

const YES_NO = [
  { value: "true", label: t("people.panel.customField.yes") },
  { value: "false", label: t("people.panel.customField.no") },
];
