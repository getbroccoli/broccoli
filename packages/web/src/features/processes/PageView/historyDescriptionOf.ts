import type { RecordDescription } from "@/features/records";

import { textValueOf, type ListRecordType } from "./listField";

/** What history needs of a module type: its title field, and each field's label and formatted value. */
export function historyDescriptionOf(type: ListRecordType, today: string): RecordDescription {
  return {
    titleField: type.titleField,
    fields: type.fields.map((field) => ({
      key: field.name,
      label: field.label,
      editor: "text",
      markdown: field.kind === "MARKDOWN",
      format: (value) => textValueOf(field, value, today),
    })),
  };
}
