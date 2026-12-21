import { readdirSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import type { Plugin } from "vite";

/** Vite's default extension order. `.ts` is tried before `.tsx`. */
const EXTENSIONS = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"];

type DirEntry = { name: string; directory: boolean };

/**
 * The file to load when a case-insensitive disk would give Vite a different one.
 * On macOS, `./TextDiff` becomes `textDiff.ts` and the module graph throws before the app renders.
 * Returns null when that choice is already the exact file, so Vite keeps resolving it.
 */
export function exactCaseFile(entries: readonly string[], requested: string): string | null {
  const exact = namedFile(entries, requested, sameText);
  const folded = namedFile(entries, requested, sameFold);
  if (!exact || exact === folded) return null;
  return exact;
}

/**
 * The folder to load when a differently cased file would hide it.
 * On macOS, `./PersonalListViews` becomes `personalListViews.ts` instead of that folder's index.
 */
export function exactCaseDirectory(entries: readonly DirEntry[], requested: string): string | null {
  const files = entries.filter((entry) => !entry.directory).map((entry) => entry.name);
  const folder = entries.find((entry) => entry.directory && entry.name === requested);
  if (!folder) return null;
  // Vite tries `Name.ts` before the `Name/` folder. That is the right file when the case matches,
  // and the wrong file when only `name.ts` exists beside the folder `Name`.
  const exact = namedFile(files, requested, sameText);
  const folded = namedFile(files, requested, sameFold);
  if (!folded || folded === exact) return null;
  return folder.name;
}

/** The exact `index` file inside a folder, in Vite's extension order. */
export function indexSource(entries: readonly string[]): string | null {
  return namedFile(entries, "index", sameText);
}

/** Resolves a relative import to its exact-cased file when the case-insensitive match differs. */
export function exactCaseResolve(): Plugin {
  return {
    name: "exact-case-resolve",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || !source.startsWith(".")) return null;
      return caseExactPath(importer, source);
    },
  };
}

function caseExactPath(importer: string, source: string): string | null {
  const [pathname, suffix] = splitSuffix(source);
  const target = resolve(dirname(importer.split("?")[0] ?? importer), pathname);
  const parent = dirname(target);
  const requested = basename(target);
  const entries = readEntries(parent);
  if (!entries) return null;
  const files = entries.filter((entry) => !entry.directory).map((entry) => entry.name);
  const file = exactCaseFile(files, requested);
  if (file) return resolve(parent, file) + suffix;
  const folder = exactCaseDirectory(entries, requested);
  if (!folder) return null;
  const index = indexSource(readNames(resolve(parent, folder)));
  if (!index) return null;
  return resolve(parent, folder, index) + suffix;
}

function readEntries(directory: string): DirEntry[] | null {
  try {
    return readdirSync(directory, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      directory: entry.isDirectory(),
    }));
  } catch {
    return null;
  }
}

function readNames(directory: string): string[] {
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
}

function sameText(entry: string, name: string): boolean {
  return entry === name;
}

function sameFold(entry: string, name: string): boolean {
  return entry.toLowerCase() === name.toLowerCase();
}

function namedFile(
  entries: readonly string[],
  requested: string,
  same: (entry: string, name: string) => boolean,
): string | null {
  const direct = entries.find((entry) => same(entry, requested));
  if (direct) return direct;
  if (requested.includes(".")) return null;
  for (const extension of EXTENSIONS) {
    const match = entries.find((entry) => same(entry, requested + extension));
    if (match) return match;
  }
  return null;
}

function splitSuffix(source: string): [string, string] {
  const query = source.indexOf("?");
  if (query === -1) return [source, ""];
  return [source.slice(0, query), source.slice(query)];
}
