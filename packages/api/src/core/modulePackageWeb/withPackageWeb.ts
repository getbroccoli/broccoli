import type { ModulePackageWeb } from "../moduleManifest";
import { packageWebUrl } from "./packageWebUrl";

const HEAD_END = "</head>";

/**
 * The web app's HTML shell naming each loaded package's web entry and stylesheet in an inert
 * `<meta>`, which the app reads before it composes; without packages, the shell as it is.
 */
export function withPackageWeb(shell: string, packages: readonly ModulePackageWeb[]): string {
  if (packages.length === 0) return shell;
  const at = shell.indexOf(HEAD_END);
  if (at === -1 || shell.indexOf(HEAD_END, at + 1) !== -1) {
    throw new Error(
      `The web app's index.html must have exactly one ${HEAD_END} for the module packages.`,
    );
  }
  const descriptors = packages.map(({ moduleId, version, web: { digest, entry, stylesheet } }) => ({
    id: moduleId,
    version,
    entry: packageWebUrl(digest, entry),
    ...(stylesheet === undefined ? {} : { stylesheet: packageWebUrl(digest, stylesheet) }),
  }));
  const meta = `<meta name="broccoli-module-packages" content="${escapeAttribute(JSON.stringify(descriptors))}">`;
  return `${shell.slice(0, at)}${meta}${shell.slice(at)}`;
}

const ATTRIBUTE_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  '"': "&quot;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};

function escapeAttribute(value: string): string {
  return value.replace(/[&"'<>]/g, (character) => ATTRIBUTE_ESCAPES[character]!);
}
