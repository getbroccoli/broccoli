import type { ComponentType } from "react";

import type { RecordHistoryQuery } from "@/__generated__/graphql";
import type { MessageKey } from "@/i18n";

/** One change of a history line, as the `RecordHistory` query reads it. */
export type HistoryChange =
  RecordHistoryQuery["recordHistory"]["edges"][number]["node"]["changes"][number];

/** One field of a record type, as its panel and its history show it. */
export interface RecordField {
  /** The history field key, such as `jobTitle`. */
  key: string;
  label: string;
  /** The panel section the field sits in, such as "Job"; none for a field shown elsewhere. */
  section?: string;
  /** A text input, a date picker, a menu of `options`, or the record type's own editor. */
  editor: "text" | "date" | "options" | ComponentType<FieldEditorProps>;
  /** What the value means, under it for those who may change it. */
  hint?: string;
  /** Names the button that empties a date; a date without it can only be replaced. */
  clearLabel?: string;
  /** Holds Markdown, which history always reads as a line diff rather than as two values. */
  markdown?: boolean;
  /** What the options editor offers, in order; it adds a "none". */
  options?: readonly { value: string; label: string }[];
  /** How a stored value shows, such as a date as "11 Dec 2026". */
  format: (value: string) => string;
  /** Never among the panel's sections: only in history, such as a person's sign-in, or elsewhere. */
  historyOnly?: boolean;
}

/**
 * What the web app knows about a record type: its fields and which one names a record. Kept in
 * the frontend until the server describes record types.
 */
export interface RecordDescription {
  fields: RecordField[];
  /** The field whose value names the record in "added …" and "removed …". */
  titleField: string;
  /**
   * How a created line reads by its cause kind instead of "added … with N fields", with `{title}`,
   * such as "set up {title}" when time off was turned on; another cause reads the generic way.
   */
  createdAs?: Partial<Record<string, MessageKey>>;
  /**
   * How a one-field change reads instead of "changed … to …"; null keeps that wording. `madeOn` is
   * the company day it was made, as `YYYY-MM-DD`.
   */
  changedAs?: (
    change: {
      field: string;
      oldValue: string | null;
      newValue: string | null;
      newLabel?: string | null;
    },
    madeOn: string,
  ) => string | null;
  /** How all the changes of one line read together, before `changedAs`; null keeps the usual wording. */
  lineAs?: (changes: readonly HistoryChange[]) => string | null;
}

/** What a field's editor gets from the panel. */
export interface FieldEditorProps {
  field: RecordField;
  /** The record the field belongs to. */
  recordId: string;
  value: string;
  invalid: boolean;
  describedBy: string | undefined;
  onChange: (value: string) => void;
  /** The person finished with the field; its value stays in the draft. */
  onDone: () => void;
  /** Escape: the field goes back to its saved value. */
  onRevert: () => void;
}
