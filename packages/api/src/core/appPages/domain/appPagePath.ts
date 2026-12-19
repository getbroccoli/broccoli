import type { PathSegment } from "../../../utils";

/** The longest address a page opens at, and the longest text a param, or one id a param lists, takes. */
const MAX_ADDRESS_LENGTH = 4_000;
const MAX_PARAM_LENGTH = 200;

/** The most records a param listing records names, as the rows ticked on a list. */
export const MAX_LISTED_RECORDS = 100;

/** A page as matching reads it: its path, and which params list records. */
type MatchedPage = {
  segments: readonly PathSegment[];
  recordParams?: Readonly<Record<string, { many?: boolean }>>;
};

/** The names of the path's params, in order. */
export function paramNamesOf(segments: readonly PathSegment[]): string[] {
  return segments.flatMap((segment) => (segment.kind === "param" ? [segment.name] : []));
}

/** The path with each param as `:`, which two pages may not share: one address would open both. */
export function addressShapeOf(segments: readonly PathSegment[]): string {
  return segments.map((segment) => (segment.kind === "static" ? segment.text : ":")).join("/");
}

/**
 * The page the address opens, with its params' values decoded once; null when none matches. One
 * trailing slash counts for nothing. A static segment beats a param at the first place two
 * matching pages differ.
 */
export function matchAddress<Page extends MatchedPage>(
  pages: readonly Page[],
  address: string,
): { page: Page; values: Record<string, string> } | null {
  if (address.length > MAX_ADDRESS_LENGTH || !address.startsWith("/")) return null;
  // The web server redirects an address that names one of its folders, such as /assets, to /assets/.
  const parts = decodedParts(address.slice(1).replace(/\/$/, ""));
  if (!parts) return null;
  const matches = pages.flatMap((page) => {
    const values = valuesOf(page, parts);
    return values ? [{ page, values }] : [];
  });
  const rank = ({ page }: { page: Page }) =>
    page.segments.map((segment) => (segment.kind === "static" ? "0" : "1")).join("");
  return matches.sort((a, b) => rank(a).localeCompare(rank(b)))[0] ?? null;
}

function decodedParts(path: string): string[] | null {
  try {
    return path.split("/").map((part) => decodeURIComponent(part));
  } catch {
    return null;
  }
}

function valuesOf(
  { segments, recordParams }: MatchedPage,
  parts: readonly string[],
): Record<string, string> | null {
  if (segments.length !== parts.length) return null;
  const values: Record<string, string> = {};
  for (const [index, segment] of segments.entries()) {
    const part = parts[index]!;
    if (segment.kind === "static" && part !== segment.text) return null;
    if (segment.kind === "param") {
      const many = recordParams?.[segment.name]?.many === true;
      const texts = many ? part.split(",") : [part];
      if (texts.length > MAX_LISTED_RECORDS) return null;
      if (texts.some((text) => text.length < 1 || text.length > MAX_PARAM_LENGTH)) return null;
      values[segment.name] = part;
    }
  }
  return values;
}
