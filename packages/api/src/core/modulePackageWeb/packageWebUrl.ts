import { posix } from "node:path";

/** The path every package web file is served under; nothing else answers there. */
export const PACKAGE_WEB_PREFIX = "/module-packages/";
const DIGEST_PREFIX = "sha256:";
/** The only file types served from a package, by extension, with the type each is sent as. */
export const PACKAGE_WEB_CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/** Where the app's origin serves a file of a loaded package's `web/` folder; the digest makes it immutable. */
export function packageWebUrl(digest: string, path: string): string {
  return `${PACKAGE_WEB_PREFIX}${digest.slice(DIGEST_PREFIX.length)}/${path}`;
}

/**
 * The package digest and archive path a request path names, or undefined for anything that is not
 * a `.js` or `.css` file under `web/`; each segment is decoded alone, so none can name another folder.
 */
export function parsePackageWebPath(
  requestPath: string,
): { digest: string; path: string } | undefined {
  if (!requestPath.startsWith(PACKAGE_WEB_PREFIX)) return undefined;
  const [hex, ...encoded] = requestPath.slice(PACKAGE_WEB_PREFIX.length).split("/");
  if (!/^[0-9a-f]{64}$/.test(hex!)) return undefined;
  const segments = encoded.map(decodeSegment);
  if (segments.some((segment) => segment === undefined)) return undefined;
  const path = segments.join("/");
  if (segments[0] !== "web" || !Object.hasOwn(PACKAGE_WEB_CONTENT_TYPES, posix.extname(path))) {
    return undefined;
  }
  return { digest: `${DIGEST_PREFIX}${hex}`, path };
}

function decodeSegment(segment: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return undefined;
  }
  const unsafe = decoded === "" || decoded === "." || decoded === ".." || /[/\\]/.test(decoded);
  return unsafe ? undefined : decoded;
}
