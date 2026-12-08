/**
 * The address of an app page of the same module: each `:name` segment of the path takes its
 * param's value, encoded; null when a param is missing, empty, "." or "..", which the browser
 * would read as a step in the path, so nothing moves.
 */
export function addressOf(
  page: string,
  params: Readonly<Record<string, unknown>> = {},
): string | null {
  const segments = page.split("/").map((segment) => {
    if (!segment.startsWith(":")) return segment;
    const value = params[segment.slice(1)];
    const text = typeof value === "string" || typeof value === "number" ? String(value) : "";
    return ["", ".", ".."].includes(text) ? null : encodeURIComponent(text);
  });
  return segments.includes(null) ? null : segments.join("/");
}

/** A `then.navigate`'s params with each `{ "$result": key }` read from the action's result. */
export function withResult(
  params: Readonly<Record<string, unknown>> = {},
  result: unknown,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => [
      name,
      isResultRead(value) ? (isRecord(result) ? result[value.$result] : undefined) : value,
    ]),
  );
}

function isResultRead(value: unknown): value is { $result: string } {
  return isRecord(value) && typeof value.$result === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
