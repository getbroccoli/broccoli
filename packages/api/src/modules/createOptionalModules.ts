import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import {
  createModuleOptionsService,
  type ModuleOptionsService,
  parseModuleOptionDeclarations,
} from "../core/moduleOptions";
import { createPackageDemoFill, type PackageDemoFillService } from "./demo";
import type {
  OptionalModule,
  OptionalModuleContribution,
  OptionalModuleDependencies,
} from "./optionalModule";

/**
 * Creates the optional modules in start order, each with the exports of the modules it depends on
 * and a reader of its own options, plus the once-per-sandbox fill of the package modules' demo parts;
 * fails the start on a malformed options declaration.
 */
export function createOptionalModules(
  core: ModuleDependencies,
  ordered: readonly OptionalModule[],
  shared: Omit<OptionalModuleDependencies, "options">,
): {
  created: Map<string, OptionalModuleContribution>;
  moduleOptions: ModuleOptionsService;
  packageDemo: PackageDemoFillService;
} {
  // Read only once every module is created and its declaration parsed below.
  const moduleOptions = createModuleOptionsService({ ...core, declarations: () => declarations });
  const created = new Map<string, OptionalModuleContribution>();
  for (const { definition } of ordered) {
    const providers = definition.dependsOn.flatMap((id) => {
      const provider = created.get(id);
      return provider ? [[id, provider.exports] as const] : [];
    });
    const options = moduleOptions.readerOf(definition.id);
    created.set(
      definition.id,
      definition.create({ ...shared, options, ...Object.fromEntries(providers) }),
    );
  }
  const declarations = parseModuleOptionDeclarations(
    [...created].map(([id, { options, permissions }]) => ({
      id,
      options,
      profiles: permissions?.profiles?.map(({ key }) => key) ?? [],
    })),
  );
  const packageDemo = createPackageDemoFill({
    transact: core.transact,
    logger: core.logger,
    employees: shared.employees,
    // Only a package has a web entry; a built-in demo part already ran in prepare.
    parts: ordered.flatMap(({ definition: { id }, web }) => {
      const demo = web === undefined ? undefined : created.get(id)?.parts?.demo;
      return demo ? [{ moduleId: id, demo }] : [];
    }),
  });
  return { created, moduleOptions, packageDemo };
}

/**
 * Each module's declaration: the definition's id and dependencies, which startup ordered by,
 * whatever the module's contribution holds.
 */
export function moduleDeclarationsOf(
  ordered: readonly OptionalModule[],
  created: ReadonlyMap<string, OptionalModuleContribution>,
): (OptionalModuleContribution & { id: string; dependsOn: readonly string[] })[] {
  return ordered.map(({ definition: { id, dependsOn } }) => ({
    ...created.get(id)!,
    id,
    dependsOn,
  }));
}
