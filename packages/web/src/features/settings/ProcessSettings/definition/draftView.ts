import type { ProcessBuilderQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type FieldToken, tokensOf } from "./fieldTokens";
import type { Clause, DefinitionDraft } from "./processDefinition";

export type ProcessCatalog = ProcessBuilderQuery["processCatalog"];
export type CatalogRecordType = ProcessCatalog["recordTypes"][number];

/** A value of the form or the event, which conditions and texts may name. */
export interface ValueField {
  name: string;
  label: string;
  kind: "text" | "date" | "choice";
  options: readonly { value: string; label: string }[];
}

/** A draft with what its trigger lets the steps name. */
export interface DraftView {
  definition: DefinitionDraft;
  /** The record the process is about; undefined while nothing starts it, or when each event names one. */
  recordType: CatalogRecordType | undefined;
  fields: ValueField[];
  /** What the event that starts it is called; empty for another start. */
  eventLabel: string;
  /** Whether it can be about a person, who has a first name and a manager. */
  hasPerson: boolean;
  tokens: FieldToken[];
}

export function draftViewOf(definition: DefinitionDraft, catalog: ProcessCatalog): DraftView {
  const subject = definition.subject?.recordType;
  const fields = valueFieldsOf(definition, catalog);
  const { trigger } = definition;
  const hasPerson = subject === undefined || PERSON_TYPES.includes(subject);
  return {
    definition,
    recordType: catalog.recordTypes.find(({ type }) => type === subject),
    fields,
    eventLabel: trigger?.kind === "on_event" ? eventLabelOf(trigger.event, catalog) : "",
    hasPerson,
    tokens: tokensOf(fields, hasPerson),
  };
}

/** The label of a record's date or person field, or its name when the catalog lost it. */
export function fieldLabelOf({ recordType }: DraftView, name: string): string {
  const fields = [...(recordType?.dateFields ?? []), ...(recordType?.employeeFields ?? [])];
  return fields.find((field) => field.name === name)?.label ?? name;
}

/** A condition on a value, with nothing chosen yet; a date is only looked at for being soon. */
export function blankClause({ name, kind }: ValueField): Clause {
  return kind === "date" ? { field: name, withinDays: 1 } : { field: name, in: [] };
}

/** The record types a process is about a person with; an event may name the type itself. */
const PERSON_TYPES = ["employee", "from_event"];

function eventLabelOf(type: string, { events }: ProcessCatalog): string {
  const known = events.find((event) => event.type === type);
  return known?.label ?? t("processBuilder.start.event.unknown");
}

function valueFieldsOf({ trigger }: DefinitionDraft, { events }: ProcessCatalog): ValueField[] {
  if (trigger?.kind === "on_form") {
    return trigger.fields.map(({ key, label, kind, options = [] }) => ({
      name: key,
      label,
      kind,
      options: options.map((option) => ({ value: option, label: option })),
    }));
  }
  if (trigger?.kind !== "on_event") return [];
  const event = events.find(({ type }) => type === trigger.event);
  return (event?.fields ?? []).map(({ name, label, options }) => ({
    name,
    label,
    kind: options ? "choice" : "text",
    options: options ?? [],
  }));
}
