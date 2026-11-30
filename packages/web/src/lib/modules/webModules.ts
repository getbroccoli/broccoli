import type { Icon } from "@phosphor-icons/react";
import { type LinkProps, notFound } from "@tanstack/react-router";

/** What a module adds to the web app around its own pages; the API's `enabledModules` says whether it runs. */
export interface WebModule {
  /** The API module's id, as `enabledModules` names it, such as `timeOff`. */
  id: string;
  /** Items in the app menu, after the built-in ones. */
  appNav?: ModuleNavItem[];
  /** Items in Settings' Areas menu, after Terms. */
  settingsNav?: ModuleNavItem[];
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

/** The registered modules the build runs, in registration order. */
export function webModulesOf(enabledModules: ReadonlySet<string>): WebModule[] {
  return registered.filter(({ id }) => enabledModules.has(id));
}

/** For a route's `beforeLoad`: a page of a module the build leaves out is not found. */
export function requireModule(enabledModules: ReadonlySet<string>, id: string): void {
  if (!enabledModules.has(id)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    throw notFound();
  }
}
