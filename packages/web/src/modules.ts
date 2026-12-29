import type { WebModuleDefinition } from "@getbroccoli/web-sdk/module";

import { addWebModules, checkWebModules } from "@/addWebModules";
import { expensesWebModule } from "@getbroccoli/module-expenses/web";
import { inventoryWebModule } from "@getbroccoli/module-inventory/web";
import { timeOffWebModule } from "@getbroccoli/module-time-off/web";
import { leaveOutWebModule } from "@/lib/modules";
import { checkModulePages, mountModulePages } from "@/mountModulePages";

/**
 * Adds every web module's parts and pages once at page load, before the router reads them: the
 * built-in modules, then the packaged ones the server loaded, without any the app cannot take.
 */
export function composeWebModules(packaged: readonly WebModuleDefinition[]) {
  const webModules = [...BUILT_IN_WEB_MODULES, ...usablePackagedModules(packaged)] as const;
  addWebModules(webModules);
  return {
    routeTree: mountModulePages(webModules),
    moduleCaches: webModules.flatMap(({ cache }) => cache ?? []),
  };
}

const BUILT_IN_WEB_MODULES = [timeOffWebModule, expensesWebModule, inventoryWebModule] as const;

/** The packaged modules that fit beside the built-in ones and those before them. */
function usablePackagedModules(packaged: readonly WebModuleDefinition[]): WebModuleDefinition[] {
  const usable: WebModuleDefinition[] = [];
  for (const definition of packaged) {
    const candidates = [...BUILT_IN_WEB_MODULES, ...usable, definition];
    try {
      checkWebModules(candidates);
      checkModulePages(candidates);
      usable.push(definition);
    } catch (error) {
      leaveOutWebModule(definition.id, error);
    }
  }
  return usable;
}
