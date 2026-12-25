import type { CustomFieldReadingFragment } from "@/__generated__/graphql";
import { dateText, type RecordField } from "@/features/records";
import { t } from "@/i18n";

import { AnyEmployeePicker } from "../EmployeePicker";

/** A custom field as a panel reads it. */
export type CustomField = CustomFieldReadingFragment["field"];

/**
 * A record's custom fields as its panel and its history show them, in position order. A choice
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

/** A record's custom values by field id, as the text its panel edits; null is empty. */
export function customValues(
  readings: readonly CustomFieldReadingFragment[],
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
      return { editor: "date", format: dateText };
    case "NUMBER":
      return { editor: "text", format: groupedNumber };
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

/**
 * "1,650" for a stored 1650, with every decimal someone typed, so a small change shows in history.
 * Text that is no number, such as one held before the field's kind changed, shows as it is.
 */
function groupedNumber(value: string): string {
  if (value.trim() === "" || !Number.isFinite(Number(value))) return value;
  return Number(value).toLocaleString("en-GB", { maximumFractionDigits: 20 });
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
