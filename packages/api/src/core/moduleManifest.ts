import type { BetterAuthPlugin } from "better-auth";
import type express from "express";
import { satisfies } from "semver";
import { type ModuleDefinition, type ModuleManifest, SDK_VERSION } from "@broccoli/sdk/module";
import type { EmployeeDirectory, ProfileDefinitions } from "@broccoli/sdk/security";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import type { AgentSecurityResolver } from "./agentAccess";
import type { MigrationJournal } from "./db";
import type { Resolvers } from "./graphql";
import type { AddApprovedPeople, PasswordResetEmailService, SetupDemo } from "./instance";
import type { SecurityResolver } from "./security";

/**
 * A module built into the API: what any module contributes, and what only the API's own modules
 * add as well.
 */
export interface BuiltInModuleManifest extends ModuleManifest {
  /** Checked against the whole schema's generated resolver types. */
  resolvers?: Resolvers;
  /** The record types the module owns that keep history: who may read it and how to load them. */
  recordTypes?: RecordTypeRegistry;
  /**
   * HTTP routes under `/api/` that GraphQL cannot serve, such as images; `publicOrigin` is the
   * origin browsers reach the instance at, and `resolveAgentSecurity` checks the token of a
   * person's own agent.
   */
  router?: (
    resolveSecurity: SecurityResolver,
    publicOrigin: (request: express.Request) => Promise<string>,
    resolveAgentSecurity: AgentSecurityResolver,
  ) => express.Router;
  /** Endpoints under `/api/auth/` that sign people in, on both modes; the module's router mounts first. */
  authPlugin?: BetterAuthPlugin;
}

/** Every module of the API, and what self-hosted setup and sign-in need from them. */
export interface Modules {
  manifests: readonly BuiltInModuleManifest[];
  setupDemo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  /** What permission checks read about people. */
  employeeDirectory: EmployeeDirectory;
  /** The built-in permission profiles with the grants the build's modules add. */
  profiles: ProfileDefinitions;
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
  /** The optional modules' own migrations, applied after core's. */
  migrations: readonly MigrationJournal[];
  /** Checks the modules' custom fields against the stored ones once migrated, then serves them. */
  loadCustomFields: () => Promise<void>;
  /** The public processes' links and routes, for visitors who do not sign in; mounted before the web app. */
  publicProcesses: express.RequestHandler;
}

/**
 * A build's optional modules, each after the modules it depends on; refuses a module whose id is
 * taken, one built for another SDK, one that depends on a module the build does not run, and
 * modules in a cycle.
 */
export function startOrder<Module extends { definition: ModuleDefinition<never, unknown> }>(
  modules: readonly Module[],
  sharedKeys: readonly string[],
  builtInIds: readonly string[],
) {
  const byId = new Map<string, Module>();
  for (const module of modules) {
    const { definition } = module;
    // Its exports reach dependants under its id, so the id must not replace a handle they get.
    if (sharedKeys.includes(definition.id) || byId.has(definition.id)) {
      throw new Error(
        `Module ${definition.id} has the id of another module or of a handle Broccoli passes to modules.`,
      );
    }
    byId.set(definition.id, module);
  }
  for (const { definition } of modules) {
    if (!satisfies(SDK_VERSION, definition.sdkRange)) {
      throw new Error(
        `Module ${definition.id} was built for SDK ${definition.sdkRange}, but this build has SDK ${SDK_VERSION}.`,
      );
    }
    const missing = definition.dependsOn.find((id) => !byId.has(id) && !builtInIds.includes(id));
    if (missing !== undefined) {
      throw new Error(
        `Module ${definition.id} depends on ${missing}, which this build does not run.`,
      );
    }
  }
  const ordered: Module[] = [];
  const visiting: string[] = [];
  const visit = (module: Module) => {
    const { id, dependsOn } = module.definition;
    if (ordered.includes(module)) return;
    if (visiting.includes(id)) {
      const cycle = [...visiting.slice(visiting.indexOf(id)), id].join(" → ");
      throw new Error(`Modules depend on each other in a cycle: ${cycle}.`);
    }
    visiting.push(id);
    for (const dependency of dependsOn) {
      const provider = byId.get(dependency);
      if (provider) visit(provider);
    }
    visiting.pop();
    ordered.push(module);
  };
  modules.forEach(visit);
  return ordered;
}
