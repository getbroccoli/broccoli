/** Which columns a person hid and in what order they want the rest, by column id. */
export interface ColumnsState {
  order: string[];
  hidden: string[];
}

/** The key under which a person's column choice for a table is saved in the browser. */
export function columnsStorageKey(userId: string, tableId: string): string {
  return `broccoli:table:${userId}:${tableId}:columns`;
}

/** Reads a saved column choice; anything unreadable counts as none. */
export function parseColumnsState(raw: string | null): ColumnsState | undefined {
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return undefined;
    const { order, hidden } = value as Record<string, unknown>;
    return isStringArray(order) && isStringArray(hidden) ? { order, hidden } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The columns in the order to show, each with whether it shows. The first id is the pinned
 * column: always first and visible. Saved ids of columns that are gone are dropped, new
 * columns come last and visible, and one column besides the pinned one always stays visible.
 */
export function arrangeColumns(
  ids: string[],
  state: ColumnsState | undefined,
): { id: string; visible: boolean }[] {
  const [pinned, ...rest] = ids;
  if (pinned === undefined) return [];
  const known = new Set(rest);
  const saved = [...new Set(state?.order.filter((id) => known.has(id)))];
  const ordered = [...saved, ...rest.filter((id) => !saved.includes(id))];
  // A column the saved order does not know is new, so it shows.
  const hidden = new Set(state?.hidden.filter((id) => saved.includes(id)));
  const showsOne = ordered.some((id) => !hidden.has(id));
  return [
    { id: pinned, visible: true },
    ...ordered.map((id, index) => ({
      id,
      visible: !hidden.has(id) || (!showsOne && index === 0),
    })),
  ];
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
