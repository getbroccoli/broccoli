/** The first type that has started for the person, or the first that will when none has. */
export function firstStarted<T extends { startsOn?: string | null }>(
  types: readonly T[],
): T | undefined {
  return types.find(({ startsOn }) => !startsOn) ?? types[0];
}
