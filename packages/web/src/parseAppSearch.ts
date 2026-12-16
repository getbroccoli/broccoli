import { defaultParseSearch } from "@tanstack/react-router";

/** Reads a list's text params literally when they look like JSON numbers, booleans or null. */
export function parseAppSearch(raw: string): Record<string, unknown> {
  const search: Record<string, unknown> = defaultParseSearch(raw);
  return LITERAL_TEXT_PARAMS.reduce((result, key) => {
    if (typeof result[key] === "string" || !Object.hasOwn(result, key)) return result;
    const values = new URLSearchParams(raw).getAll(key);
    return values.length === 1 ? { ...result, [key]: values[0] } : result;
  }, search);
}

const LITERAL_TEXT_PARAMS = ["view", "q"] as const;
