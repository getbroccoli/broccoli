import { LABEL_COLOURS } from "@/features/labels";
import type { RecordDescription } from "@/features/records";
import { t } from "@/i18n";

import { dateTimeTextOf, textValueOf, type ListRecordType } from "./listField";

/** What history needs of a module type: its title field, and each field's label and formatted value. */
export function historyDescriptionOf(type: ListRecordType): RecordDescription {
  return {
    titleField: type.titleField,
    fields: [
      ...type.fields.map((field) => ({
        key: field.name,
        label: field.label,
        editor: "text" as const,
        markdown: field.kind === "MARKDOWN",
        format: (value: string) =>
          field.kind === "DATETIME" ? dateTimeTextOf(value) : textValueOf(field, value),
      })),
      {
        key: "recordColour",
        label: t("processes.page.recordColour"),
        editor: "text",
        format: colourNameOf,
      },
    ],
  };
}

function colourNameOf(stored: string): string {
  const colour = LABEL_COLOURS.find((option) => option.toLowerCase() === stored);
  return colour ? t(`labels.colour.${colour}`) : stored;
}
