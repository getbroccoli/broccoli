import type { DocumentNode } from "graphql";
import type { ComponentType } from "react";

import type { HistoryChange } from "../people";

/** A module's part of Settings › People › Employment terms: a section in each terms' record, a list column and Publish. */
export interface TermsSettingsPart {
  /** The operation the person also needs to see the part, on top of the one Settings › People › Employment terms opens with. */
  operation?: string;
  /** Its section's edit, open one at a time with the working week's; a hook, called each render. */
  useEdit: (terms: SettingsTerms) => TermsSectionEdit;
  /** Its section in a set of terms' record, after the working week; it reads its own data. */
  Section: ComponentType<TermsSectionProps>;
  /** Its column in the terms list, after the working week's: each terms' text by id, null until read; a hook. */
  listColumn?: { header: string; useValues: () => ReadonlyMap<string, string> | null };
  /** Its drafts on a set of terms, and what publishing them from `startDate` does; a hook. */
  usePublish: (termsId: string, startDate: string | null) => PublishPart;
  /** How a change it wrote reads in a set of terms' history, made on `madeOn`; null for another's. */
  historyChangedAs?: (change: HistoryChange & { madeOn: string }) => string | null;
}

/** A set of terms as a module's section needs it. */
export interface SettingsTerms {
  id: string;
  name: string;
  peopleCount: number;
}

/** A section's edit in a set of terms' record, as the record's footer and discard check see it. */
export interface TermsSectionEdit {
  open: boolean;
  /** Changed since it opened, so opening another asks to discard first. */
  dirty: boolean;
  canSave: boolean;
  saving: boolean;
  save: () => Promise<void>;
  close: () => void;
}

export interface TermsSectionProps {
  terms: SettingsTerms;
  /** The module's own edit, from `useEdit`. */
  edit: TermsSectionEdit;
  /** Opens one of the section's editors once the record allows: after asking to discard another's changes. */
  requestOpen: (open: () => void) => void;
}

/** What Publish does with a module's drafts on a set of terms. */
export interface PublishPart {
  /** Not read yet: Publish waits, so it never leaves a draft out. */
  pending: boolean;
  /** Reading failed; Publish waits for `retry`. */
  failed: boolean;
  retry: () => void;
  /** The drafts, as Publish takes them. */
  drafts: { id: string; revision: number }[];
  /** Which start dates its drafts allow: any day, or only the start of this or the next leave year. */
  allowedStarts: "ANY_DAY" | "LEAVE_YEAR_START";
  /** Drafts that only remove something: another owner only they reach starts unticked. */
  removalDraftIds: string[];
  /** What each draft changes from the date, in list order. */
  changes: PublishChange[];
  /** The module's queries to read again once the terms are published. */
  refetchAfterPublish: DocumentNode[];
}

export interface PublishChange {
  title: string;
  detail: string;
  /** The start dates of planned changes after the date, which publishing replaces. */
  replacesPlanned: string[];
}

/** The app's queries of one set of terms and the terms list, by operation name, refetched after a change to their rules. */
export const TERMS_SETTINGS_QUERIES = ["EmploymentTermsStack", "EmploymentTerms"];
