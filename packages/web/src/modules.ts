import type { WebModuleDefinition } from "@getbroccoli/web-sdk/module";

import { addWebModules } from "@/addWebModules";
import { timeOffWebModule } from "@getbroccoli/module-time-off/web";
import { mountModulePages } from "@/mountModulePages";

/**
 * Adds every web module's parts and pages once at page load, before the router reads them: the
 * built-in modules, then the packaged ones the server loaded.
 */
export function composeWebModules(packaged: readonly WebModuleDefinition[]) {
  const webModules = [timeOffWebModule, ...packaged] as const;
  addWebModules(webModules);
  return {
    routeTree: mountModulePages(webModules),
    moduleCaches: webModules.flatMap(({ cache }) => cache ?? []),
  };
}
