/** The options whose name has the searched text, those that start with it first. */
export function matchingOptions<Option extends { name: string }>(
  options: readonly Option[],
  search: string,
): Option[] {
  const text = search.trim().toLowerCase();
  const startsWithText = ({ name }: Option) => Number(name.toLowerCase().startsWith(text));
  return options
    .filter(({ name }) => name.toLowerCase().includes(text))
    .toSorted((a, b) => startsWithText(b) - startsWithText(a));
}
