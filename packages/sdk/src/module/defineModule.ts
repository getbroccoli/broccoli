// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import packageJson from "../../package.json" with { type: "json" };

import type { ModuleContribution, ModuleParts } from "./moduleContribution";
import type { ModuleCreateDependencies } from "./moduleCreateDependencies";

/** The version of `@getbroccoli/sdk` this build has, which a module's `sdkRange` must include. */
export const SDK_VERSION: string = packageJson.version;

/**
 * A module as Broccoli starts it: who it is, which modules' handles it takes, and how it builds
 * what it adds from them.
 */
export interface ModuleDefinition<Dependencies, Contribution> {
  /** Its id, such as `timeOff`. */
  id: string;
  /** The module's own version, which need not match the package that holds it. */
  version: string;
  /**
   * The `@getbroccoli/sdk` versions the module was built for, as its package's peer range, such as
   * `^0.1.0`; Broccoli does not start with a module whose range excludes its SDK.
   */
  sdkRange: string;
  /** The ids of the modules whose handles `create` takes; the composition passes the handles. */
  dependsOn: readonly string[];
  /**
   * Called once by the composition with the handles and core services the module takes; builds the
   * module's own services and returns what it adds.
   */
  create(dependencies: Dependencies): Contribution;
}

/** Declares a module; the composition calls its `create` when Broccoli starts. */
export function defineModule<
  const DependencyId extends string,
  Contribution extends InferableContribution,
  Dependencies extends Partial<ModuleCreateDependencies> = ModuleCreateDependencies &
    Record<ProviderIds<DependencyId>, unknown>,
>(
  definition: ModuleDefinition<Dependencies, CheckedContribution<Contribution>> & {
    dependsOn: readonly DependencyId[] &
      (UndeclaredProviderIds<NoInfer<Dependencies>, NoInfer<DependencyId>> extends never
        ? unknown
        : `Undeclared id: ${UndeclaredProviderIds<NoInfer<Dependencies>, NoInfer<DependencyId>> &
            string}`);
  },
): ModuleDefinition<Dependencies, Contribution> {
  return definition;
}

/** `ModuleContribution`, with `parts` left open so a misspelt part name still infers. */
type InferableContribution = Omit<ModuleContribution, "parts"> & { parts?: object };

/** Provider ids named by a literal `dependsOn`; a widened `string` list names none. */
type ProviderIds<DependencyId extends string> = string extends DependencyId
  ? never
  : Exclude<DependencyId, keyof ModuleCreateDependencies>;

/** Provider ids named on `create` that `dependsOn` does not list. */
type UndeclaredProviderIds<Dependencies, DependencyId extends string> = Exclude<
  keyof Dependencies,
  keyof ModuleCreateDependencies | ProviderIds<DependencyId>
>;

/** `Contribution`, with each key the module contract does not have named in the compiler error. */
type CheckedContribution<Contribution extends InferableContribution> = Contribution &
  UnknownKeys<Exclude<KeysOf<Contribution>, keyof ModuleContribution>> & {
    parts?: Partial<ModuleParts> &
      UnknownKeys<Exclude<KeysOf<Contribution["parts"]>, keyof ModuleParts>>;
  };

/** Names each key the contract does not have, so the compiler error quotes it. */
type UnknownKeys<Keys extends PropertyKey> = {
  [Key in Keys & string]: `Unknown key: ${Key}`;
};

/** Keys of every object in a union, so a key in one returned alternative is still checked. */
type KeysOf<Value> = Value extends unknown ? keyof Value : never;
