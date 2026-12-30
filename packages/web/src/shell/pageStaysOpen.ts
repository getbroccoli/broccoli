/**
 * Whether a move between addresses, each given as its route match ids, leaves the page on screen:
 * a panel over it opened, closed or, with `panelOpen`, moved on to another record.
 */
export function pageStaysOpen(
  before: readonly string[],
  now: readonly string[],
  panelOpen: boolean,
): boolean {
  const opened = now.includes(before.at(-1) ?? "");
  const closed = before.includes(now.at(-1) ?? "");
  return opened || closed || (panelOpen && before.at(-2) === now.at(-2));
}
