/** Whether a visit to a list, with this raw query string, opens the view saved last time. */
export function shouldRestoreListView(rawSearch: string): boolean {
  return rawSearch === "" || rawSearch === "?";
}

/**
 * What to save of a list's search params: everything the person chose, never the page cursor.
 * Undefined when nothing differs from the defaults, so the saved view is removed.
 */
export function listViewToSave(
  search: Record<string, unknown>,
  defaults: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const chosen = Object.entries(search).filter(
    ([key, value]) => key !== "after" && !isEmpty(value) && value !== defaults[key],
  );
  return chosen.length > 0 ? Object.fromEntries(chosen) : undefined;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}
