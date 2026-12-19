import type { FieldError } from "@getbroccoli/sdk";
import { type FieldShownWhen, fieldShownWhenSchema } from "@getbroccoli/sdk/customFields";
import type { FieldDescription, RecordType } from "@getbroccoli/sdk/records";

import type { CustomField } from "./customField";

/** A record type's fields as a rule reads them: its built-in ones and its active custom fields. */
interface RecordFields {
  fields: readonly CustomField[];
  builtInFields: readonly FieldDescription[];
}

/**
 * The fields with each rule a field of theirs may hold, and the ids of the fields whose rule is
 * dropped because it names a field of its record type that cannot decide (one the record type no
 * longer has, one that is not a choice or link, a sensitive one, or one with a rule of its own) or
 * an option its choice does not offer. Those fields show always.
 */
export function withValidShownRules(
  fields: readonly CustomField[],
  builtInFieldsOf: (recordType: RecordType) => readonly FieldDescription[],
): { fields: CustomField[]; ignored: string[] } {
  const ignored = fields.flatMap(({ id, recordType, shownWhen }) => {
    if (!shownWhen) return [];
    const record = {
      fields: fields.filter((field) => field.recordType === recordType),
      builtInFields: builtInFieldsOf(recordType),
    };
    return fits(shownWhen, controllingFields(record)) ? [] : [id];
  });
  return {
    fields: fields.map((field) =>
      ignored.includes(field.id) ? { ...field, shownWhen: undefined } : field,
    ),
    ignored,
  };
}

/**
 * Refuses a Settings field's rule: `in_use` when the field decides when another field shows, and
 * `invalid` when it names a field that cannot decide or a value its choice does not offer.
 */
export function shownRuleErrors(
  field: Pick<CustomField, "id" | "shownWhen">,
  record: RecordFields,
): FieldError[] {
  const rule = field.shownWhen;
  if (!rule) return [];
  const others = record.fields.filter(({ id }) => id !== field.id);
  if (others.some(({ shownWhen }) => shownWhen?.field === field.id)) {
    return [{ field: "shownWhen", code: "in_use" }];
  }
  const decides =
    fieldShownWhenSchema.safeParse(rule).success &&
    fits(rule, controllingFields({ ...record, fields: others }));
  return decides ? [] : [{ field: "shownWhen", code: "invalid" }];
}

/** Whether a rule names a field that can decide and, for a choice, only options it offers. */
function fits(rule: FieldShownWhen, controlling: Map<string, string[] | null>): boolean {
  const options = controlling.get(rule.field);
  return (
    rule.values.length > 0 &&
    rule.values.length <= VALUE_LIMIT &&
    options !== undefined &&
    (options === null || rule.values.every((id) => options.includes(id)))
  );
}

/** The most values one rule may name, as many as a choice may offer. */
const VALUE_LIMIT = 100;

/**
 * The fields a rule may name, each with the option ids it offers, or null for a link whose values
 * are record ids: choices with options and links, neither sensitive nor with a rule of their own.
 */
function controllingFields({ fields, builtInFields }: RecordFields): Map<string, string[] | null> {
  const controlling = new Map<string, string[] | null>();
  for (const { name, kind, options, shownWhen } of builtInFields) {
    if (shownWhen) continue;
    if (kind === "link") controlling.set(name, null);
    if (kind === "choice" && options?.length)
      controlling.set(
        name,
        options.map(({ id }) => id),
      );
  }
  for (const { id, type, sensitive, shownWhen, options } of fields) {
    if (type === "choice" && !sensitive && !shownWhen) {
      controlling.set(
        id,
        options.map((option) => option.id),
      );
    }
  }
  return controlling;
}
