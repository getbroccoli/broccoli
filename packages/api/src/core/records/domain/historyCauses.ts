import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";

/** A module as the history cause checks read it: its id and the words it gives its own causes. */
export interface HistoryCauseModule {
  id: string;
  historyCauses?: Readonly<Record<string, string>>;
}

/**
 * Refuses, naming the module and the key, a cause label whose id its module does not namespace or
 * another module already labels, so one cause never reads two ways.
 */
export function checkHistoryCauses(modules: readonly HistoryCauseModule[]): void {
  const declared = modules.flatMap(({ id, historyCauses = {} }) =>
    Object.keys(historyCauses).map((key) => ({ id, key })),
  );
  const seen = new Set<string>();
  checkEach(declared, ({ id, key }) => {
    if (!isNamespacedBy(id, key) || key !== key.toLowerCase()) {
      throw moduleProblem(
        id,
        `history cause ${key} must be a lowercase ${id}.<name>, starting with its module id`,
      );
    }
    if (seen.has(key)) {
      throw moduleProblem(id, `history cause ${key} is already declared`);
    }
    seen.add(key);
  });
}

/** Each module's cause labels, by cause key, for the API to give the causes it reads. */
export function historyCausesOf(
  modules: readonly HistoryCauseModule[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    modules.flatMap(({ historyCauses = {} }) => Object.entries(historyCauses)),
  );
}
