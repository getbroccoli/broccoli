/** A record id read from page state: a string, or null for anything else, such as an empty selection. */
export function idOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
