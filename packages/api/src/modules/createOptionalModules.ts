import type {
  ModuleContribution,
  ModuleCreateDependencies,
  ModuleDependencies,
} from "@getbroccoli/sdk/module";
import {
  type ProfileDefinitions,
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
} from "@getbroccoli/sdk/security";

import { postgresName } from "../core/db";
import {
  createModuleOptionsService,
  type ModuleOptionsService,
  parseModuleOptionDeclarations,
} from "../core/moduleOptions";
import { ModuleDefinitionInvalid, moduleProblem } from "../utils";
import { moduleScopedNotifications } from "./boundNotifications";
import { createPackageDemoFill, type PackageDemoFillService } from "./demo";
import { createEmployeeSetupService } from "./employees";
import type { OptionalModule } from "./optionalModule";

/**
 * Creates the optional modules in start order, each with the exports of the modules it depends on
 * and a reader of its own options, plus the once-per-sandbox fill of the package modules' demo parts;
 * fails the start on a malformed options declaration.
 */
export function createOptionalModules(
  core: ModuleDependencies,
  ordered: readonly OptionalModule[],
  shared: Omit<ModuleCreateDependencies, "options">,
  profileDefinitions: () => ProfileDefinitions = () => PERMISSION_PROFILES,
): {
  created: Map<string, ModuleContribution>;
  moduleOptions: ModuleOptionsService;
  packageDemo: PackageDemoFillService;
} {
  // Read only once every module is created and its declaration parsed below.
  const moduleOptions = createModuleOptionsService({ ...core, declarations: () => declarations });
  const created = new Map<string, ModuleContribution>();
  for (const { definition } of ordered) {
    created.set(definition.id, createdModule(definition, created, shared, moduleOptions));
  }
  const declarations = parseModuleOptionDeclarations(
    [...created].map(([id, { options, permissions }]) => ({
      id,
      options,
      profiles: permissions?.profiles?.map(({ key }) => key) ?? [],
    })),
  );
  const employeeSetup = createEmployeeSetupService();
  const system = PrincipalSecurityContext.system();
  const packageDemo = createPackageDemoFill({
    transact: core.transact,
    logger: core.logger,
    employees: shared.employees,
    hasDemoPeople: () => employeeSetup.hasDemoEmployees(system, core.orm),
    // Only a package has a web entry; a built-in demo part already ran in prepare. Its key is the
    // journal a copy of live already holds, so prepare can claim it without knowing the modules.
    parts: ordered.flatMap(({ definition: { id }, migrations, web }) => {
      const contribution = created.get(id);
      const demo = web === undefined ? undefined : contribution?.parts?.demo;
      // shortcut: a published module with no journal looks new to a copy of live and fills again; record live's module ids if one ships sample data.
      const journalKey = migrations ? postgresName(migrations.table) : id;
      const profileKeys = contribution?.permissions?.profiles?.map(({ key }) => key) ?? [];
      return demo ? [{ moduleId: id, key: journalKey, demo, profileKeys }] : [];
    }),
    profileDefinitions,
  });
  return { created, moduleOptions, packageDemo };
}

/** One module, with the scoped notifications handle winning over anything a provider exports. */
function createdModule(
  definition: OptionalModule["definition"],
  created: ReadonlyMap<string, ModuleContribution>,
  shared: Omit<ModuleCreateDependencies, "options">,
  moduleOptions: ModuleOptionsService,
): ModuleContribution {
  const providers = definition.dependsOn.flatMap((id) => {
    const provider = created.get(id);
    return provider ? [[id, provider.exports] as const] : [];
  });
  return createModule(definition, {
    ...shared,
    options: moduleOptions.readerOf(definition.id),
    ...Object.fromEntries(providers),
    notifications: moduleScopedNotifications(definition.id, shared.notifications),
  });
}

/** Names the module whose `create` throws, so a package that throws goes off as stopped working. */
function createModule(
  definition: OptionalModule["definition"],
  dependencies: Parameters<OptionalModule["definition"]["create"]>[0],
): ModuleContribution {
  try {
    return definition.create(dependencies);
  } catch (error) {
    if (error instanceof ModuleDefinitionInvalid) throw error;
    throw moduleProblem(definition.id, "could not be created", { cause: error });
  }
}

/**
 * Each module's declaration: the definition's id and dependencies, which startup ordered by,
 * whatever the module's contribution holds.
 */
export function moduleDeclarationsOf(
  ordered: readonly OptionalModule[],
  created: ReadonlyMap<string, ModuleContribution>,
): (ModuleContribution & { id: string; dependsOn: readonly string[] })[] {
  return ordered.map(({ definition: { id, dependsOn } }) => ({
    ...created.get(id)!,
    id,
    dependsOn,
  }));
}
