import type { ApolloCache } from "@apollo/client";
import type { Icon } from "@phosphor-icons/react";
import { type LinkProps, notFound, useRouteContext } from "@tanstack/react-router";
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
  /** The module's lines in a person's history. */
  employeeHistory?: {
    /** The fields it writes, which belong with the person's employment terms; `x.*` covers each `x.` field. */
    fields: string[];
    /** How a change to one of them reads after its author; null for a field it does not write. */
    changedAs: (change: HistoryChange) => string | null;
  };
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
