/**
 * A module as Broccoli starts it: who it is, which modules' handles it takes, and how it builds
 * what it adds from them.
 */
export interface ModuleDefinition<Dependencies, Contribution> {
  /** Its id, such as `timeOff`. */
  id: string;
  /** The module's own version, which need not match the package that holds it. */
  version: string;
  /** The ids of the modules whose handles `create` takes; the composition passes the handles. */
  dependsOn: readonly string[];
  /**
   * Called once by the composition with the handles and core services the module takes; builds the
   * module's own services and returns what it adds.
   */
  create(dependencies: Dependencies): Contribution;
}

/** Declares a module; the composition calls its `create` when Broccoli starts. */
export function defineModule<Dependencies, Contribution>(
  definition: ModuleDefinition<Dependencies, Contribution>,
): ModuleDefinition<Dependencies, Contribution> {
  return definition;
}
