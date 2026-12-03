/**
 * A module as Broccoli starts it: who it is, which modules' handles it takes, and how it builds
 * what it adds from them.
 */
export interface ModuleDefinition<Dependencies, Contribution> {
  /** Its id, such as `timeOff`. */
  id: string;
  /** Its package version. */
  version: string;
  /** The ids of the modules whose handles `create` takes. */
  dependsOn: readonly string[];
  /** Builds the module's own services once from the handles Broccoli passes and returns what it adds. */
  create(dependencies: Dependencies): Contribution;
}

/** Declares a module; Broccoli injects its dependencies when it starts. */
export function defineModule<Dependencies, Contribution>(
  definition: ModuleDefinition<Dependencies, Contribution>,
): ModuleDefinition<Dependencies, Contribution> {
  return definition;
}
