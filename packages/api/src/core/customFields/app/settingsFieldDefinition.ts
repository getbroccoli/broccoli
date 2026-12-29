import { invalidInput } from "@getbroccoli/sdk";
import type {
  CustomFieldOption,
  CustomFieldType,
  FieldShownWhen,
} from "@getbroccoli/sdk/customFields";

import {
  type CustomField,
  SETTINGS_MODULE,
  nextPosition,
  optionIds,
  settingsFieldId,
} from "../domain";
import type { CustomFieldRecord } from "./customFieldDefinitions";

/** A field to add: its type and label, and a choice's options in order. */
export interface CustomFieldCreateInput {
  recordType: string;
  type: CustomFieldType;
  label: string;
  /** Asks for a column in the record type's list; false by default. */
  inList?: boolean;
  /** Lets only a grant naming the field reach it; needs changing permissions too. */
  sensitive?: boolean;
  /** The choice's options in order; none for other types. */
  options?: { label: string }[];
  /** Shows the field only while another field of the record holds one of these values. */
  shownWhen?: FieldShownWhen;
}

/** The parts of a field to change; the options are all of them, in their new order. */
export interface CustomFieldUpdateInput {
  id: string;
  label?: string;
  position?: number;
  inList?: boolean;
  active?: boolean;
  sensitive?: boolean;
  options?: { id?: string; label: string; active?: boolean }[];
  /** The field's new rule; null shows it always. */
  shownWhen?: FieldShownWhen | null;
}

/** The definition of the field this input describes: named after its label, after the record type's last field. */
export function settingsFieldDefinition(
  input: CustomFieldCreateInput,
  record: CustomFieldRecord,
  stored: readonly CustomField[],
): CustomField {
  return {
    id: settingsFieldId(
      input.label,
      stored.map(({ id }) => id),
    ),
    module: SETTINGS_MODULE,
    recordType: record.recordType,
    on: record.recordType,
    type: input.type,
    label: input.label.trim(),
    position: nextPosition(record.fields.map(({ position }) => position)),
    inList: input.inList ?? false,
    sensitive: input.sensitive ?? false,
    active: true,
    options:
      input.type === "choice"
        ? optionsOf(
            (input.options ?? []).map(({ label }) => label),
            [],
          )
        : [],
    ...(input.shownWhen && { shownWhen: input.shownWhen }),
  };
}

/** The field with the parts these changes name, every existing option kept, in the order sent. */
export function settingsFieldAfter(
  before: CustomField,
  changes: CustomFieldUpdateInput,
): CustomField {
  return {
    ...before,
    ...(changes.label !== undefined && { label: changes.label.trim() }),
    ...(changes.position !== undefined && { position: changes.position }),
    ...(changes.inList !== undefined && { inList: changes.inList }),
    ...(changes.active !== undefined && { active: changes.active }),
    ...(changes.sensitive !== undefined && { sensitive: changes.sensitive }),
    ...(changes.options !== undefined && {
      options: optionsAfterChange(before, changes.options),
    }),
    ...(changes.shownWhen !== undefined && { shownWhen: changes.shownWhen ?? undefined }),
  };
}

/** These option labels with ids named after them, in order. */
function optionsOf(labels: readonly string[], takenIds: readonly string[]): CustomFieldOption[] {
  const ids = optionIds(labels, takenIds);
  return labels.map((label, index) => ({
    id: ids[index]!,
    label: label.trim(),
    position: index + 1,
    active: true,
  }));
}

/** The options in the order sent, each keeping its id and, left out, its active flag; a new one is named after its label. */
function optionsAfterChange(
  before: CustomField,
  sent: readonly { id?: string; label: string; active?: boolean }[],
): CustomFieldOption[] {
  const removed = before.options.find(({ id }) => !sent.some((option) => option.id === id));
  if (removed) throw invalidInput([{ field: "options", code: "removed" }]);
  const storedIds = before.options.map(({ id }) => id);
  const sentIds = sent.flatMap(({ id }) => (id === undefined ? [] : [id]));
  const idsAreInvalid =
    sentIds.some((id) => !storedIds.includes(id)) || new Set(sentIds).size < sentIds.length;
  if (idsAreInvalid) throw invalidInput([{ field: "options", code: "invalid" }]);
  const named = optionIds(
    sent.flatMap(({ id, label }) => (id === undefined ? [label] : [])),
    storedIds,
  );
  const kept = new Map(before.options.map((option) => [option.id, option]));
  let nextId = 0;
  return sent.map((option, index) => {
    const existing = option.id === undefined ? undefined : kept.get(option.id);
    return {
      id: existing?.id ?? named[nextId++]!,
      label: option.label.trim(),
      position: index + 1,
      active: option.active ?? existing?.active ?? true,
    };
  });
}
