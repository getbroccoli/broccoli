/**
 * The first type that has started for the person, or the first that will when none has. A type they
 * are not offered has no `startsOn` at all, so it never counts as started.
 */
export function firstStarted<T extends { startsOn?: string | null }>(
  types: readonly T[],
): T | undefined {
  return types.find(({ startsOn }) => startsOn === null) ?? types[0];
}
