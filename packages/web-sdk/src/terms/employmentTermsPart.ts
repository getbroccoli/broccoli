import type { ComponentType } from "react";

/** A module's rows on a person's Employment terms tab, with their edit and what a move does to them. */
export interface EmploymentTermsPart {
  /** The module's edit on the tab, open one at a time with the others; a hook, called each render. */
  useEdit: (person: { employeeId: string; firstName: string }) => TermsTabEdit;
  /** Its rows in the terms card, after the working week; it reads its own data. */
  Rows: ComponentType<EmploymentTermsRowsProps>;
  /** A line under the rows, such as when a period the module counts in starts. */
  Note?: ComponentType<{ employeeId: string }>;
  /**
   * What `move` does to the module's settings, for its save line: what of their own the person
   * keeps, by name, and what it says if they have no working week from its date; until read, pending. A hook.
   */
  useMoveFacts: (move: TermsMove | null) => MoveFacts;
  /** What saving a change to the person's terms or week from a date does to the module, for save lines. */
  saveNote?: (change: { firstName: string; startDate: string; today: string }) => string | null;
}

/** What a terms move does to a module's settings. */
export interface MoveFacts {
  /** The settings of their own the first person moved keeps, by name, for a one-person save line. */
  ownSettings: string[];
  /** What the module says when the first person moved has no working week from the move's date; null for nothing. */
  noWeekNote: string | null;
  /** Everyone moved who keeps settings of their own in the module, by employee id. */
  peopleWithOwnSettings: string[];
  /** Not read yet, so the move's save line is not complete. */
  pending: boolean;
  failed: boolean;
}

/** An edit on the Employment terms tab, as the panel's footer and its unsaved-changes check see it. */
export interface TermsTabEdit {
  /** What is being edited; null while closed. */
  mode: string | null;
  /** It holds changes, so leaving asks first. */
  changed: boolean;
  /** What saving does; null while it can't be saved. */
  line: string | null;
  saving: boolean;
  close: () => void;
  save: () => Promise<void>;
}

/** A terms change being edited on the tab, as its preview reads it. */
export interface TermsMove {
  employeeIds: string[];
  /** Null: no terms. */
  termsId: string | null;
  startDate: string;
}

export interface EmploymentTermsRowsProps {
  employeeId: string;
  firstName: string;
  /** The person reads about themselves: "Your own". */
  viewerIsPerson: boolean;
  /** The module's own edit, from `useEdit`; null for who may not edit. */
  edit: TermsTabEdit | null;
  /** Another edit is open on the tab. */
  locked: boolean;
  earliest: string;
  termsOn: (date: string) => { termsId: string; termsName: string } | null;
  /** The terms the person is on today. */
  currentTermsName: string;
  /** A terms change being edited, for what it changes; null without one. */
  move: TermsMove | null;
}
