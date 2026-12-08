import type { RecordListTypeQuery } from "@/__generated__/graphql";
import type { RecordDescription } from "@/features/records";

import { textValueOf } from "./listField";

/** A record type as the record port describes it to a page. */
type PageRecordType = RecordListTypeQuery["recordTypes"][number];

/** What history needs of a module type: its title field, and each field's label and formatted value. */
export function historyDescriptionOf(type: PageRecordType): RecordDescription {
  return {
    titleField: type.titleField,
    fields: type.fields.map((field) => ({
      key: field.name,
      label: field.label,
      editor: "text",
      format: (value) => textValueOf(field, value) ?? value,
    })),
  };
}
