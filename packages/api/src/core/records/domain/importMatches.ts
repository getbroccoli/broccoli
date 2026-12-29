import type { FieldDescription } from "@getbroccoli/sdk/records";

import {
  IMPORTABLE_KINDS,
  type ImportColumns,
  type ImportField,
  type ImportRowReview,
  type NewLinkedRecord,
} from "./recordImport";

/**
 * Per link or person field, the ids each cell text names: the linked records whose title is the
 * text, or the person whose work email it is, keyed in lower case.
 */
export type ImportMatches = Readonly<Record<string, ReadonlyMap<string, readonly string[]>>>;

/** A link or person field mapped to a column, and the distinct texts its cells hold. */
export interface ImportCellTexts {
  field: FieldDescription;
  texts: string[];
}

/** The texts to match for each mapped link and person field; a work email in lower case. */
export function importCellTexts(
  rows: readonly (readonly string[])[],
  columns: ImportColumns,
  fields: readonly FieldDescription[],
): ImportCellTexts[] {
  return fields
    .filter(({ name, kind }) => isMatched(kind) && columns[name] !== undefined)
    .map((field) => ({
      field,
      texts: [
        ...new Set(rows.map((cells) => matchKey(field, cells[columns[field.name]!] ?? ""))),
      ].filter((text) => text !== ""),
    }));
}

/** The text a cell is matched by: its trimmed text, a work email in lower case. */
export function matchKey(field: FieldDescription, cell: string): string {
  const text = cell.trim();
  return field.kind === "person" ? text.toLowerCase() : text;
}

/** Whether a field's cells name records or people to match rather than hold the value itself. */
export function isMatched(kind: FieldDescription["kind"]): boolean {
  return kind === "link" || kind === "person";
}

/**
 * Each linked record the rows without problems create, once per link field and title,
 * with the values of the first row that names it.
 */
export function newLinkedRecords(rows: readonly ImportRowReview[]): NewLinkedRecord[] {
  const records = new Map<string, NewLinkedRecord>();
  for (const { problems, newRecords } of rows) {
    if (problems.length > 0) continue;
    for (const record of newRecords) {
      if (!records.has(newRecordKey(record))) records.set(newRecordKey(record), record);
    }
  }
  return [...records.values()];
}

/** What names one new linked record across rows: its link field and its title, in any case. */
export function newRecordKey({ field, title }: Pick<NewLinkedRecord, "field" | "title">): string {
  return JSON.stringify([field, title.toLowerCase()]);
}

/**
 * The columns that fill a new record of `link`'s type: each of its `fields` named in `extras` that
 * its create takes and an import can fill, as `<link>.<field>`.
 */
export function newRecordFields(
  link: FieldDescription,
  linked: {
    fields: readonly FieldDescription[];
    creates: readonly string[];
    extras: readonly string[];
  },
): ImportField[] {
  return linked.fields
    .filter(
      ({ name, kind }) =>
        linked.extras.includes(name) && linked.creates.includes(name) && IMPORTABLE_KINDS.has(kind),
    )
    .map((field) => ({
      ...field,
      name: `${link.name}.${field.name}`,
      label: `${link.label} ${field.label.toLowerCase()}`,
      required: false,
      ofNewRecord: { link: link.name, field: field.name },
    }));
}
