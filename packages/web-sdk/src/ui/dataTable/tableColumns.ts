/** Which columns a person hid and in what order they want them, by column id. */
export interface ColumnsState {
  order: string[];
  hidden: string[];
}

/** The least width a column takes when resized, and the least the first column takes. */
export const MIN_COLUMN_WIDTH = 80;
export const MIN_FIRST_COLUMN_WIDTH = 160;

/** The key under which a person's column choice for a table is saved in the browser. */
export function columnsStorageKey(userId: string, tableId: string): string {
  return `broccoli:table:${userId}:${tableId}:columns`;
}

/** The key under which a person's column widths for a table or list are saved. */
export function widthsStorageKey(userId: string, listId: string): string {
  return `broccoli:table:${userId}:${listId}:widths`;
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

/** Reads saved widths, dropping anything that is not a positive number of pixels. */
export function parseWidths(raw: string | null): Record<string, number> {
  if (raw === null) return {};
  try {
    return widthsOf(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** Reads a view's own widths, or the list-wide fallback's when the view has none of its own. */
export function widthsFromStorage(
  own: string | null,
  fallback: string | null,
): Record<string, number> {
  if (own !== null) {
    try {
      const value: unknown = JSON.parse(own);
      if (typeof value === "object" && value !== null && !Array.isArray(value)) {
        return widthsOf(value);
      }
    } catch {
      // Malformed own storage counts as absent and reads the fallback.
    }
  }
  return parseWidths(fallback);
}

/**
 * The columns in the order to show, each with whether it shows. Saved ids of columns that are gone
 * are dropped, new columns come last and visible, and the column shown first always shows. A save made
 * before every column could move leaves the first out, so it stays first.
 */
export function arrangeColumns(
  ids: string[],
  state: ColumnsState | undefined,
): { id: string; visible: boolean }[] {
  const [first] = ids;
  if (first === undefined) return [];
  const known = new Set(ids);
  const saved = [...new Set(state?.order.filter((id) => known.has(id)))];
  const ordered =
    saved.length === 0 || saved.includes(first)
      ? [...saved, ...ids.filter((id) => !saved.includes(id))]
      : [first, ...saved, ...ids.filter((id) => id !== first && !saved.includes(id))];
  const hidden = new Set(state?.hidden.filter((id) => saved.includes(id)));
  return ordered.map((id, index) => ({ id, visible: index === 0 || !hidden.has(id) }));
}

/** The order after a column is dragged onto another's place. */
export function movedColumns(order: readonly string[], id: string, onto: string): string[] {
  const from = order.indexOf(id);
  const to = order.indexOf(onto);
  if (from < 0 || to < 0 || from === to) return [...order];
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** A width as the table keeps it: whole pixels, and enough of them for the column and its handle. */
export function clampWidth(width: number, isFirst: boolean): number {
  const least = isFirst ? MIN_FIRST_COLUMN_WIDTH : MIN_COLUMN_WIDTH;
  return Math.max(Math.round(width), least);
}

/** The widths with this column set to `width`, clamped. */
export function withWidth(
  widths: Readonly<Record<string, number>>,
  id: string,
  width: number,
  isFirst: boolean,
): Record<string, number> {
  return { ...widths, [id]: clampWidth(width, isFirst) };
}

/** The widths without this column, which goes back to its automatic width. */
export function withoutWidth(
  widths: Readonly<Record<string, number>>,
  id: string,
): Record<string, number> {
  const next = { ...widths };
  delete next[id];
  return next;
}

function widthsOf(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0,
    ),
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}
