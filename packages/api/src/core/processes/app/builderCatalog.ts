import type {
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";

import type { ProcessCatalog, TriggeringEvents } from "../domain";

/** What a custom field of a record type is called; undefined for a field that is not one. */
export type ReadCustomFieldLabel = (recordType: RecordType, name: string) => string | undefined;

/** What a process may name, with the words admins know it by. */
export interface BuilderCatalog {
  recordTypes: BuilderRecordType[];
  events: BuilderEvent[];
}

export interface BuilderRecordType {
  type: string;
  label: string;
  dateFields: BuilderField[];
  /** The fields that name a person a task may go to. */
  employeeFields: BuilderField[];
}

export interface BuilderEvent {
  type: string;
  label: string;
  recordType: string;
  fields: BuilderField[];
}

export interface BuilderField {
  name: string;
  label: string;
  /** Every value it holds, when they are few. */
  options: { value: string; label: string }[] | null;
}

/** The registered record types and events; an event without a label is not offered. */
export function builderCatalogOf(
  { recordTypes }: ProcessCatalog,
  registry: RecordTypeRegistry,
  triggeringEvents: TriggeringEvents,
  customFieldLabel: ReadCustomFieldLabel,
): BuilderCatalog {
  return {
    recordTypes: Object.entries(recordTypes).map(([type, { dateFields, employeeFields = [] }]) => {
      const registration = (registry as Record<string, RecordTypeRegistration | undefined>)[type];
      const labels = fieldLabelsOf(registration);
      const labelOf = (name: string) =>
        labels.get(name) ?? customFieldLabel(type as RecordType, name) ?? wordsOf(name);
      const named = (name: string) => ({ name, label: labelOf(name), options: null });
      return {
        type,
        label: registration?.customFields?.label ?? registration?.port?.label ?? wordsOf(type),
        dateFields: dateFields.map(named),
        employeeFields: employeeFields.map(named),
      };
    }),
    events: Object.entries(triggeringEvents).flatMap(
      ([type, { label, recordType, fields = [] }]) =>
        label
          ? [
              {
                type,
                label,
                recordType,
                fields: fields.map(({ name, label: fieldLabel, options }) => ({
                  name,
                  label: fieldLabel,
                  options: options ? [...options] : null,
                })),
              },
            ]
          : [],
    ),
  };
}

function fieldLabelsOf(registration: RecordTypeRegistration | undefined): Map<string, string> {
  const described = [
    ...(registration?.customFields?.builtInFields ?? []),
    ...(registration?.port?.fields ?? []),
  ];
  return new Map(described.map(({ name, label }) => [name, label]));
}

/** A name nobody labelled, as words: "time_off" is "Time off". */
function wordsOf(name: string): string {
  const words = name.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
