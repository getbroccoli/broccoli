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
