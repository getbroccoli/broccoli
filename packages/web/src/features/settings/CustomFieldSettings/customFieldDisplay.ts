import type { CustomFieldRecordsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

/** A record type Settings lists fields for, such as People or Tasks. */
export type CustomFieldRecord = CustomFieldRecordsQuery["customFieldRecords"][number];

/** One heading of the left pane, with the records under it. */
export type RecordGroup = {
  key: string;
  label: string;
  records: readonly CustomFieldRecord[];
};

/**
 * The records as the left pane groups them: each record under its own area heading today, a
 * module's records under the module once module records take fields.
 */
export function recordGroups(
  records: readonly CustomFieldRecord[],
  options: { search: string; hideEmpty: boolean },
): RecordGroup[] {
  const query = options.search.trim().toLowerCase();
  return records
    .filter((record) => !options.hideEmpty || record.fields.length > 0)
    .filter((record) => record.label.toLowerCase().includes(query))
    .map((record) => ({ key: record.recordType, label: record.label, records: [record] }));
}

/** The record the page shows: the one the URL names, or the first one. */
export function chosenRecord(
  records: readonly CustomFieldRecord[],
  recordType: string,
): CustomFieldRecord | null {
  return records.find((record) => record.recordType === recordType) ?? records[0] ?? null;
}

/** The label of a field type, as the list and drawers name it. */
export function fieldTypeName(type: string): string {
  return t(FIELD_TYPE_KEYS[type.toLowerCase()] ?? "settings.customFields.type.other");
}

/** The type cell: a choice also counts its options, inactive ones included. */
export function typeText(field: { type: string; options: readonly unknown[] }): string {
  const name = fieldTypeName(field.type);
  if (field.type.toLowerCase() !== "choice" || field.options.length === 0) return name;
  const count = field.options.length;
  return `${name} · ${count === 1 ? t("settings.customFields.type.option") : t("settings.customFields.type.options", { count: String(count) })}`;
}

/** The list cell of a custom field: shown as a column, or not. */
export function inListText(inList: boolean): string {
  return inList ? t("settings.customFields.inList.shown") : t("settings.customFields.inList.empty");
}

/** A record's custom field count, as the left pane shows it beside the label. */
export function customCountText(count: number): string {
  return count === 0
    ? t("settings.customFields.count.noCustom")
    : t("settings.customFields.count.custom", { count: String(count) });
}

/** A module's name as Settings shows it, or its id when Settings names no module. */
export function moduleNameOf(
  modules: readonly { id: string; label: string }[],
  moduleId: string,
): string {
  return modules.find(({ id }) => id === moduleId)?.label ?? moduleId;
}

const FIELD_TYPE_KEYS: Record<string, MessageKey> = {
  text: "settings.customFields.type.text",
  number: "settings.customFields.type.number",
  date: "settings.customFields.type.date",
  boolean: "settings.customFields.type.boolean",
  choice: "settings.customFields.type.choice",
  person: "settings.customFields.type.person",
};

/** The copy that names a record type's records; a record type the web names none for gets none. */
export type RecordCopy = {
  /** Where the record's fields show, under its name. */
  where: MessageKey | null;
  /** The add drawer's note after the record's name. */
  note: MessageKey | null;
  /** The switch that shows a field as a list column. */
  listSwitch: MessageKey | null;
  /** What saving adds to every record. */
  saveLine: MessageKey | null;
  /** A Settings field's drawer sub-line. */
  sublineSettings: MessageKey | null;
  /** A module field's drawer sub-line. */
  sublineModule: MessageKey | null;
  /** The read-only drawer's note. */
  moduleNote: MessageKey | null;
  /** The record type's name in the read-only card. */
  on: MessageKey | null;
};

/** The copy of a record type, for the parts of a name the web knows how to write. */
export function recordCopy(recordType: string): RecordCopy {
  return RECORD_COPIES[recordType] ?? NO_RECORD_COPY;
}

const RECORD_COPIES: Record<string, RecordCopy> = {
  employee: {
    where: "settings.customFields.where.employee",
    note: "settings.customFields.note.employee",
    listSwitch: "settings.customFields.listSwitch.employee",
    saveLine: "settings.customFields.saveLine.employee",
    sublineSettings: "settings.customFields.subline.settings.employee",
    sublineModule: "settings.customFields.subline.module.employee",
    moduleNote: "settings.customFields.moduleNote.employee",
    on: "settings.customFields.on.employee",
  },
  task: {
    where: "settings.customFields.where.task",
    note: "settings.customFields.note.task",
    listSwitch: "settings.customFields.listSwitch.task",
    saveLine: "settings.customFields.saveLine.task",
    sublineSettings: "settings.customFields.subline.settings.task",
    sublineModule: "settings.customFields.subline.module.task",
    moduleNote: "settings.customFields.moduleNote.task",
    on: "settings.customFields.on.task",
  },
};

const NO_RECORD_COPY: RecordCopy = {
  where: null,
  note: null,
  listSwitch: null,
  saveLine: null,
  sublineSettings: null,
  sublineModule: null,
  moduleNote: null,
  on: null,
};
