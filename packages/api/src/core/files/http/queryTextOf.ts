/** A query parameter's text, when the request sent one. */
export function queryTextOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
