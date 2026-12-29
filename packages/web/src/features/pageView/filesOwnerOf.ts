import type { ListField } from "./listField";

type RecordRef = { recordType: string; recordId: string };

/**
 * The record whose attachments a field's text names: the linked record for a formula field, which
 * reads that record's text, else the record itself.
 */
export function filesOwnerOf(
  record: RecordRef,
  field: string,
  fields: readonly Pick<ListField, "name" | "formula" | "to">[],
  values: Readonly<Record<string, unknown>>,
): RecordRef {
  const named = (name: string | undefined) => fields.find((each) => each.name === name);
  const link = named(named(field)?.formula?.split(".")[0]);
  const linkedId = link && values[link.name];
  return link?.to && typeof linkedId === "string"
    ? { recordType: link.to, recordId: linkedId }
    : record;
}
