import type { ApolloCache } from "@apollo/client";
import type { Icon } from "@phosphor-icons/react";
import { type LinkProps, notFound, useRouteContext } from "@tanstack/react-router";
import type { DocumentNode } from "graphql";
import type { ComponentType } from "react";

/** What a module adds to the web app around its own pages; the API's `enabledModules` says whether it runs. */
export interface WebModule {
  /** The API module's id, as `enabledModules` names it, such as `timeOff`. */
  id: string;
  /** Items in the app menu, after the built-in ones. */
  appNav?: ModuleNavItem[];
  /** Items in Settings' Areas menu, after Terms. */
  settingsNav?: ModuleNavItem[];
  /** The module's part of a person's overview, under their key facts; it reads its own data. */
  employeeOverview?: ComponentType<{ employee: { id: string; firstName: string } }>;
  /** Drops what the module cached about a person, after a change to them that can change it. */
  forgetEmployee?: (cache: ApolloCache, employeeId: string) => void;
  /** The module's part of a person's Employment terms tab. */
  employmentTerms?: EmploymentTermsPart;
  /** The module's part of Settings › Employment terms. */
  termsSettings?: TermsSettingsPart;
  /** The module's cards on Today, in the main column and beside it; each reads its own data. */
  today?: { Main?: ComponentType<TodayCardProps>; Side?: ComponentType<TodayCardProps> };
  /** What the module lets a person's connected agent do. */
  agent?: {
    /** Prompts on Your agent to paste into the agent, before the built-in ones. */
    prompts: string[];
    /** What Your agent says the agent does with the module, as phrases: "check your leave". */
    abilities: string[];
    /** What an agent that may change things changes with the module, as a phrase: "ask for leave". */
    change: string;
    /** What the Allow page promises an agent that may change things does with the module. */
    writePromise: string;
    /** How a call of each of its tools reads in the person's activity, by tool name. */
    toolLabels: Record<string, string>;
  };
  /** The module's part of setup, whose own pages the owner fills before finishing. */
  setup?: {
    /** What its pages chose, added to what finishing setup sends. */
    finishInput: () => Record<string, unknown>;
    /** Forgets what its pages chose, once setup finishes. */
    forget: () => void;
  };
  /** The module's lines in a person's history. */
  employeeHistory?: {
    /** The fields it writes, which belong with the person's employment terms; `x.*` covers each `x.` field. */
    fields: string[];
    /** How a change to one of them reads after its author; null for a field it does not write. */
    changedAs: (change: HistoryChange) => string | null;
  };
}

/** A module's part of Settings › Employment terms: a section in each terms' record, a list column and Publish. */
export interface TermsSettingsPart {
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
  /** A draft changes how something counts, so Publish starts at a leave year by default. */
  startsLeaveYear: boolean;
  /** Drafts that only stop something: an owner they alone reach starts unticked. */
  stopVersionIds: string[];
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

/** One field's change in a history line, with the names the server gave its old and new values. */
export interface HistoryChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  oldLabel?: string | null;
  newLabel?: string | null;
}

/** A module's rows on a person's Employment terms tab, with their edit and what a move does to them. */
export interface EmploymentTermsPart {
  /** The module's edit on the tab, open one at a time with the others; a hook, called each render. */
  useEdit: (person: { employeeId: string; firstName: string }) => TermsTabEdit;
  /** Its rows in the terms card, after the working week; it reads its own data. */
  Rows: ComponentType<EmploymentTermsRowsProps>;
  /** A line under the rows, such as when the leave year starts. */
  Note?: ComponentType<{ employeeId: string }>;
  /**
   * What `move` does to the module's settings, for its save line: what of their own the person
   * keeps, by name, and whether the module applies to them from its date; until read, pending. A hook.
   */
  useMoveFacts: (move: TermsMove | null) => MoveFacts;
  /** What saving a change to the person's terms or week from a date does to the module, for save lines. */
  saveNote?: (change: { firstName: string; startDate: string; today: string }) => string | null;
}

/** What a terms move does to a module's settings. */
export interface MoveFacts {
  /** What of their own the first person moved keeps, by name, for a one-person save line. */
  keepsOwn: string[];
  /** Whether the module applies to the first person moved from the move's date. */
  applies: boolean;
  /** Everyone moved who keeps something of their own in the module, by employee id. */
  peopleKeepingOwn: string[];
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

export interface TodayCardProps {
  /** The signed-in person's employee; null for an account without one. */
  viewerId: string | null;
  /** The company's date today. */
  today: string;
}

export interface ModuleNavItem {
  to: LinkProps["to"];
  label: string;
  icon?: Icon;
}

const registered: WebModule[] = [];

/** Adds a module to the web app; `src/modules.ts` registers each one once, at page load. */
export function registerWebModule(module: WebModule): void {
  if (registered.some(({ id }) => id === module.id)) {
    throw new Error(`The web module ${module.id} is registered twice`);
  }
  registered.push(module);
}

/** Every registered module, run by the build or not: history it wrote stays readable. */
export function registeredWebModules(): readonly WebModule[] {
  return registered;
}

/** The registered modules the build runs, in registration order. */
export function webModulesOf(enabledModules: ReadonlySet<string>): WebModule[] {
  return registered.filter(({ id }) => enabledModules.has(id));
}

/** The registered modules the build runs, for a component. */
export function useWebModules(): WebModule[] {
  const { enabledModules } = useRouteContext({ from: "__root__" });
  return webModulesOf(enabledModules);
}

/** Lets every module drop what it cached about a person, after a change to them. */
export function forgetEmployeeParts(cache: ApolloCache, employeeId: string): void {
  for (const { forgetEmployee } of registered) forgetEmployee?.(cache, employeeId);
}

/** For a route's `beforeLoad`: a page of a module the build leaves out is not found. */
export function requireModule(enabledModules: ReadonlySet<string>, id: string): void {
  if (!enabledModules.has(id)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    throw notFound();
  }
}
