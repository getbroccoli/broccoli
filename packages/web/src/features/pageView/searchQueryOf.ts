/** The longest word search a list takes. */
export const MAX_SEARCH_LENGTH = 1000;

/** The most whitespace-separated words a list search takes. */
export const MAX_SEARCH_WORDS = 10;

/** The address's trimmed word search, or undefined when it is blank or the API would refuse it. */
export function searchQueryOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !isValidSearch(trimmed)) return undefined;
  return trimmed;
}

/** The words a search looks for, split on whitespace. */
export function searchWordsOf(search: string | undefined): string[] {
  const trimmed = search?.trim();
  return trimmed ? trimmed.split(/\s+/u).filter(Boolean) : [];
}

function isValidSearch(text: string): boolean {
  return (
    text.length <= MAX_SEARCH_LENGTH &&
    text.isWellFormed() &&
    !text.includes("\0") &&
    text.split(/\s+/u).length <= MAX_SEARCH_WORDS
  );
}
