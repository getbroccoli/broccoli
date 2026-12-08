/** A part of an app page's path: a fixed word, or a param that takes any text. */
export type PathSegment = { kind: "static"; text: string } | { kind: "param"; name: string };

const STATIC_SEGMENT = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PARAM_SEGMENT = /^:([a-z][A-Za-z0-9]{0,39})$/;
const MAX_SEGMENTS = 5;

/** The longest address a page opens at, and the longest text a param takes. */
const MAX_ADDRESS_LENGTH = 500;
const MAX_PARAM_LENGTH = 200;

/**
 * The path's segments, or why it is refused: not 1 to 5 segments after `/`, a segment neither a
 * static word nor a `:param`, a param named twice, or a param first.
 */
export function parseAppPagePath(path: string): PathSegment[] | string {
  if (!path.startsWith("/")) return "has a path that does not start with /";
  const parts = path.slice(1).split("/");
  if (parts.length > MAX_SEGMENTS) return `has a path of more than ${MAX_SEGMENTS} segments`;
  const segments: PathSegment[] = [];
  for (const part of parts) {
    const name = PARAM_SEGMENT.exec(part)?.[1];
    if (name && segments.some((segment) => segment.kind === "param" && segment.name === name)) {
      return `names param :${name} twice in its path`;
    }
    if (name) segments.push({ kind: "param", name });
    else if (STATIC_SEGMENT.test(part)) segments.push({ kind: "static", text: part });
    else
      return `has path segment "${part}", which is neither lowercase letters, digits and dashes nor a :param`;
  }
  return segments[0]!.kind === "static" ? segments : "has a path that starts with a param";
}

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
export function matchAddress<Page extends { segments: readonly PathSegment[] }>(
  pages: readonly Page[],
  address: string,
): { page: Page; values: Record<string, string> } | null {
  if (address.length > MAX_ADDRESS_LENGTH || !address.startsWith("/")) return null;
  // The web server redirects an address that names one of its folders, such as /assets, to /assets/.
  const parts = decodedParts(address.slice(1).replace(/\/$/, ""));
  if (!parts) return null;
  const matches = pages.flatMap((page) => {
    const values = valuesOf(page.segments, parts);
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
  segments: readonly PathSegment[],
  parts: readonly string[],
): Record<string, string> | null {
  if (segments.length !== parts.length) return null;
  const values: Record<string, string> = {};
  for (const [index, segment] of segments.entries()) {
    const part = parts[index]!;
    if (segment.kind === "static" && part !== segment.text) return null;
    if (segment.kind === "param") {
      if (part.length < 1 || part.length > MAX_PARAM_LENGTH) return null;
      values[segment.name] = part;
    }
  }
  return values;
}
