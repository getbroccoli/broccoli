import type { SecurityContext } from "../security";
import type { RecordType } from "./recordHistory";

/**
 * A format people can export records in, such as the file an accounting app imports. It is
 * registered under `<module id>.<name>`; Broccoli lists it, previews it, downloads it and
 * remembers which records went out in it.
 */
export interface RecordExportRegistration {
  /** What people pick it by, such as "Sage 50". */
  label: string;
  /** The type it exports, which may be another module's. */
  recordType: RecordType;
  /** What one row stands for, shown after the count of records, such as "one row per line". */
  summary: string;
  /** Whether the caller may use it; without it, everyone who may read the type can. */
  allowed?(ctx: SecurityContext): Promise<boolean>;
  /** What it asks before it makes the file; `write` gets every answer. */
  inputs?: readonly RecordExportInput[];
  /** A sentence shown above Download, such as what downloading does not do. */
  note?: string;
  /** The type's own CSV: people download it at once, and it never counts as exported. */
  plain?: boolean;
  /**
   * Makes the file from these records, at most 10,000 and only ones the caller may read. It runs
   * for the preview, the download and every later download, so it changes nothing.
   */
  write(
    ctx: SecurityContext,
    recordIds: readonly string[],
    inputs: RecordExportInputValues,
  ): Promise<RecordExportContent>;
}

/** One question a format asks. */
export interface RecordExportInput {
  name: string;
  label: string;
  kind: "date";
}

/** The answers by input name; a date is `YYYY-MM-DD`. */
export type RecordExportInputValues = Readonly<Record<string, string>>;

/** What a format made of the records. */
export interface RecordExportContent {
  /**
   * The rows people see in the preview, at most 10,000, each with the same headers in the same
   * order. They are also the CSV file, unless there is a `file`. `null` is a missing value, which
   * the preview points out; `""` is empty on purpose.
   */
  rows: readonly RecordExportRow[];
  problems?: readonly RecordExportProblem[];
  /** The file to download in place of the rows' CSV, for a layout that is not a table with headers. */
  file?: { name: string; text: string };
  /** What people should know before they download, such as the account it pays from. */
  facts?: readonly RecordExportFact[];
}

/** One row by header. */
export type RecordExportRow = Readonly<Record<string, string | null>>;

/** Something wrong with the file, as a sentence that says how to fix it. */
export interface RecordExportProblem {
  message: string;
  /** The records it is about, which people may leave out; none when it is about the whole file. */
  recordIds?: readonly string[];
  /** Whether it stops the download. */
  blocks: boolean;
}

/** A labelled line in the panel, with a link to where it is set. */
export interface RecordExportFact {
  label: string;
  text: string;
  /** `to` is a path in the app, such as `/settings/expenses`. */
  link?: { label: string; to: string };
}
