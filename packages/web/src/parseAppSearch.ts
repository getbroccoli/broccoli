import { defaultParseSearch } from "@tanstack/react-router";

/** Reads the list's view as a slug, including slugs that look like JSON primitives. */
export function parseAppSearch(raw: string): Record<string, unknown> {
  const search: Record<string, unknown> = defaultParseSearch(raw);
  if (typeof search.view !== "string" && Object.hasOwn(search, "view")) {
    const views = new URLSearchParams(raw).getAll("view");
    if (views.length === 1) return { ...search, view: views[0] };
  }
  return search;
}
