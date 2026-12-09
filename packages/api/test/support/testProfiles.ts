import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import { assembleProfiles } from "../../src/core/security";

/** A module's manifest permissions, registered by a package's test support. */
export interface DeclaringModule {
  id: string;
  permissions?: unknown;
}

const declaringModules: DeclaringModule[] = [];

/** Adds a module's permission declarations for the contexts tests build, as composition registers them at startup. */
export function registerTestModule(module: DeclaringModule): void {
  const known = declaringModules.findIndex(({ id }) => id === module.id);
  if (known === -1) declaringModules.push(module);
  else declaringModules[known] = module;
}

/** Code's profiles with every registered module's declarations, as the server assembles them. */
export function registeredProfiles(): ProfileDefinitions {
  return assembleProfiles(declaringModules, []);
}
