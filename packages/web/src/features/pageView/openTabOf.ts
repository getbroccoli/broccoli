/** The tab to open: the one the address asks for when it is shown, else the first shown tab. */
export function openTabOf(asked: unknown, shown: readonly string[]): string | null {
  return typeof asked === "string" && shown.includes(asked) ? asked : (shown[0] ?? null);
}
