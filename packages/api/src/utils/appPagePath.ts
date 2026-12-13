/** A part of an app page's path: a fixed word, or a param that takes any text. */
export type PathSegment = { kind: "static"; text: string } | { kind: "param"; name: string };

const STATIC_SEGMENT = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PARAM_SEGMENT = /^:([a-z][A-Za-z0-9]{0,39})$/;
const MAX_SEGMENTS = 5;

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

/** Whether this address can be declared as an app menu entry. */
export function isStaticAppPagePath(path: string): boolean {
  return !/[^/a-z0-9-]/.test(path) && Array.isArray(parseAppPagePath(path));
}
