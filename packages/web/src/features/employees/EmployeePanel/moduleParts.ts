import type { ApolloCache } from "@apollo/client";
import type { ComponentType } from "react";

import { extensionPoint } from "@/lib/modules";

/** Modules' parts of a person's overview, under their key facts; each reads its own data. */
export const personOverviewParts =
  extensionPoint<ComponentType<{ employee: { id: string; firstName: string } }>>(
    "a person's overview",
  );

/** How each module drops what it cached about a person, after a change to them that can change it. */
export const personCacheParts =
  extensionPoint<(cache: ApolloCache, employeeId: string) => void>("a person's cache");

/** Modules' lines in a person's history. */
export const personHistoryParts = extensionPoint<{
  /** The fields it writes, which belong with the person's employment terms; `x.*` covers each `x.` field. */
  fields: string[];
  /** How a change to one of them reads after its author; null for a field it does not write. */
  changedAs: (change: HistoryChange) => string | null;
}>("a person's history");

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

/** Modules' rows on a person's Employment terms tab, with their edit and what a move does to them. */
export const employmentTermsParts = extensionPoint<EmploymentTermsPart>(
  "a person's Employment terms tab",
);

/** What a terms move does to each enabled module's settings, for its save line. */
export function useModuleMoveFacts(move: TermsMove | null): MoveFacts[] {
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  return employmentTermsParts.useParts().map((part) => part.useMoveFacts(move));
}

/** What enabled modules say a change to a person's terms or week from a date does to them. */
export function useModuleSaveNotes() {
  const parts = employmentTermsParts.useParts();
  return (change: { firstName: string; startDate: string; today: string }) =>
    parts.flatMap(({ saveNote }) => saveNote?.(change) ?? []);
}

/** One field's change in a history line, with the names the server gave its old and new values. */
export interface HistoryChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  oldLabel?: string | null;
  newLabel?: string | null;
}
