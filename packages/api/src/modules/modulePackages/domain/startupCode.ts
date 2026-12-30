import { posix } from "node:path";
import { gzipSync } from "node:zlib";
import { initSync, parse } from "es-module-lexer";

import type { TarEntry } from "./tarArchive";

/** What a package adds to the first page everyone loads, compressed, and what to change about it. */
export interface StartupCode {
  startupBytes: number;
  warnings: string[];
}

/** Measures the web entry and every file it needs at once; it reads the code and never runs it. */
export function measureStartupCode(entries: readonly TarEntry[], webEntry: string): StartupCode {
  const files = new Map(entries.map(({ path, content }) => [path, content]));
  const paths = new Set([webEntry]);
  const libraries = new Set<string>();
  let startupBytes = 0;
  let readBytes = 0;
  // The set grows while it is walked, which reaches every file the read ones import.
  for (const path of paths) {
    const content = files.get(path);
    if (!content) continue;
    startupBytes += gzipSync(content).length;
    if (readBytes + content.length > MAX_READ_BYTES) continue;
    readBytes += content.length;
    for (const name of importsNeededAtOnce(content.toString("utf8"))) {
      if (name.startsWith(".")) paths.add(posix.join(posix.dirname(path), name));
      else libraries.add(name);
    }
  }
  return { startupBytes, warnings: warningsAbout(startupBytes, libraries) };
}

function importsNeededAtOnce(code: string): string[] {
  initSync();
  try {
    const [imports] = parse(code);
    return imports.flatMap(({ n: name, d: dynamicAt }) =>
      name !== undefined && dynamicAt === -1 ? [name] : [],
    );
  } catch {
    // Its size still counts; the sandbox reports code that does not run.
    return [];
  }
}

function warningsAbout(startupBytes: number, libraries: ReadonlySet<string>): string[] {
  const heavy = HEAVY_LIBRARIES.filter((name) => libraries.has(name));
  return [
    ...(startupBytes > MAX_STARTUP_KB * 1000
      ? [
          `This module adds ${Math.ceil(startupBytes / 1000)} kB of code to the first page everyone loads; keep it under ${MAX_STARTUP_KB} kB. Load pages, tabs and forms with lazy(); ${GUIDE}`,
        ]
      : []),
    ...(heavy.length > 0
      ? [
          `Every page now loads ${heavy.join(", ")} first, because the web entry needs it. Import it only from code loaded with lazy(); ${GUIDE}`,
        ]
      : []),
  ];
}

const GUIDE = 'see "The web entry" in the guide.';
/** As much as the web build lets each built-in module add; `packages/web/startupLimit.ts`. */
const MAX_STARTUP_KB = 35;
/** Reading the imports of more code can take more memory than the upload's worker has; the rest only counts its size. */
const MAX_READ_BYTES = 1024 * 1024;
/**
 * The app's shared libraries that its own first page does not load whole; each adds 20 to 180 kB.
 * shortcut: written by hand from one build, measure them in the web build when the list goes stale.
 */
const HEAVY_LIBRARIES = ["markdown", "records", "ui", "tasks", "terms", "pages"].map(
  (name) => `@getbroccoli/web-sdk/${name}`,
);
