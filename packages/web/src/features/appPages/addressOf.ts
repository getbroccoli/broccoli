import { MAX_LISTED_RECORDS } from "@getbroccoli/web-sdk/pages";

import { t } from "@/i18n";

/**
 * The address of an app page of the same module: each `:name` segment of the path takes its
 * param's value, encoded, or a list of ids, each encoded, joined with commas; null when a param is
 * missing, empty, "." or "..", which the browser would read as a step in the path, or a list is
 * empty, longer than a page takes, or holds an id that is not such text or holds a comma, so nothing moves.
 */
export function addressOf(
  page: string,
  params: Readonly<Record<string, unknown>> = {},
): string | null {
  const segments = page
    .split("/")
    .map((segment) => (segment.startsWith(":") ? segmentOf(params[segment.slice(1)]) : segment));
  return segments.includes(null) ? null : segments.join("/");
}

/**
 * The current address with each path segment that reads `from` swapped for `to`, encoded, so a page
 * whose address was built from a field stays open after a save renames it; null when no segment
 * reads `from`, nothing changed, either is not text (a number another field could share with the
 * address), or `to` is no usable segment (as `addressOf` refuses).
 */
export function renamedAddress(address: string, from: unknown, to: unknown): string | null {
  if (typeof from !== "string" || typeof to !== "string") return null;
  const next = segmentOf(to);
  if (from === "" || next === null || from === to) return null;
  const segments = address.split("/");
  const renamed = segments.map((segment) => (decodedOf(segment) === from ? next : segment));
  return renamed.some((segment, index) => segment !== segments[index]) ? renamed.join("/") : null;
}

/** A param's value as a path segment, encoded; null for one the browser would read as a step in the path. */
function segmentOf(value: unknown): string | null {
  if (Array.isArray(value)) return listSegmentOf(value);
  const text = textOf(value);
  return ["", ".", ".."].includes(text) ? null : encodeURIComponent(text);
}

/** Why no address holds the params: one lists more records than a page takes; null otherwise. */
export function tooManyListedReason(params: Readonly<Record<string, unknown>> = {}): string | null {
  const tooMany = Object.values(params).some(
    (value) => Array.isArray(value) && value.length > MAX_LISTED_RECORDS,
  );
  return tooMany ? t("appPages.tooManyListed", { count: String(MAX_LISTED_RECORDS) }) : null;
}

/** Ids as one segment, as a page param listing records reads them; null for more than a page takes. */
function listSegmentOf(ids: readonly unknown[]): string | null {
  if (ids.length > MAX_LISTED_RECORDS) return null;
  const segments = ids.map((id) =>
    typeof id === "string" && !id.includes(",") ? segmentOf(id) : null,
  );
  return segments.length === 0 || segments.includes(null) ? null : segments.join(",");
}

function textOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** A segment as text; one that is not valid percent-encoding reads as itself. */
function decodedOf(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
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
