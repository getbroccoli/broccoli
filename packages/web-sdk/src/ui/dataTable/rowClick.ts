const INTERACTIVE = "a, button, input, select, textarea, [role=button], [role=checkbox]";

/** The parts of a row's click event that decide whether it opens the row. */
export type RowClick = {
  target: { closest(selector: string): unknown };
  currentTarget: { contains(node: never): boolean };
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
};

/**
 * Whether a click opens its row: not on a link or control, not modified, and not from a menu or
 * dialog the row rendered in a portal, whose clicks reach the row through React's tree.
 */
export function rowClickOpens({ target, currentTarget, metaKey, ctrlKey, shiftKey }: RowClick) {
  if (!currentTarget.contains(target as never)) return false;
  return !target.closest(INTERACTIVE) && !metaKey && !ctrlKey && !shiftKey;
}
