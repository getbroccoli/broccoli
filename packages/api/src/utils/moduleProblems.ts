/** One problem of a module's definition, as the start check that found it words it. */
export interface ModuleProblem {
  moduleId: string;
  message: string;
}

/** A definition the start refuses, with every problem the checks reached, one per line. */
export class ModuleDefinitionInvalid extends Error {
  // Private, so the error compares to a plain Error of the same message, as tests assert it.
  readonly #problems: readonly ModuleProblem[];

  constructor(problems: readonly ModuleProblem[], options?: ErrorOptions) {
    super(problems.map(({ message }) => message).join("\n"), options);
    this.#problems = problems;
  }

  get problems(): readonly ModuleProblem[] {
    return this.#problems;
  }
}

/** The refusal of one problem, naming the module as every refused declaration reads. */
export function moduleProblem(
  moduleId: string,
  reason: string,
  options?: ErrorOptions,
): ModuleDefinitionInvalid {
  return new ModuleDefinitionInvalid(
    [{ moduleId, message: `Module ${moduleId}: ${reason}.` }],
    options,
  );
}

/**
 * Collects the problems of independent checks, so one refusal lists them all. Any other error
 * passes through at once: it is a fault, not a problem of the definition.
 */
export function collectProblems() {
  const problems: ModuleProblem[] = [];
  const take = (error: unknown) => {
    if (!(error instanceof ModuleDefinitionInvalid)) throw error;
    // Two checks may read the same declaration, such as profiles and operations `permissions`.
    const known = new Set(problems.map(({ message }) => message));
    problems.push(...error.problems.filter(({ message }) => !known.has(message)));
  };
  return {
    /** Runs a check later ones do not build on; its problems wait for `throwIfAny`. */
    check<T>(run: () => T): T | undefined {
      try {
        return run();
      } catch (error) {
        take(error);
        return undefined;
      }
    },
    /** Runs a step later ones build on; a problem there refuses with every problem found so far. */
    need<T>(run: () => T): T {
      try {
        return run();
      } catch (error) {
        take(error);
        throw new ModuleDefinitionInvalid(problems);
      }
    },
    throwIfAny(): void {
      if (problems.length > 0) throw new ModuleDefinitionInvalid(problems);
    },
  };
}

/** Checks every item, so a problem in one does not hide the next; returns the results of the sound ones. */
export function checkEach<Item, Result>(
  items: Iterable<Item>,
  check: (item: Item, index: number) => Result,
): Result[] {
  const problems = collectProblems();
  const results: Result[] = [];
  let index = 0;
  for (const item of items) {
    const at = index++;
    problems.check(() => results.push(check(item, at)));
  }
  problems.throwIfAny();
  return results;
}
