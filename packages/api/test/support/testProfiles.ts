import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import {
  assembleProfiles,
  type GrantableField,
  type GrantingModule,
} from "../../src/core/security";

/**
 * A module's manifest permissions, registered by a package's test support; with its record types'
 * permission objects and properties when its grants narrow them, and the custom fields its grants
 * name, as the server reads them.
 */
export type DeclaringModule = Pick<
  GrantingModule,
  "id" | "permissions" | "objects" | "properties"
> & { fields?: readonly GrantableField[] };

const declaringModules: DeclaringModule[] = [];

/** Adds a module's permission declarations for the contexts tests build, as composition registers them at startup. */
export function registerTestModule(module: DeclaringModule): void {
  const known = declaringModules.findIndex(({ id }) => id === module.id);
  if (known === -1) declaringModules.push(module);
  else declaringModules[known] = module;
}

/** Code's profiles with every registered module's declarations, as the server assembles them. */
export function registeredProfiles(): ProfileDefinitions {
  return declaredProfiles(declaringModules);
}

/** Code's profiles with these modules' declarations added. */
export function declaredProfiles(modules: readonly DeclaringModule[]): ProfileDefinitions {
  return assembleProfiles(
    modules,
    modules.flatMap(({ fields = [] }) => fields),
  );
}
