import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import type { Plugin } from "vite";

/** Compressed JavaScript the page may load at once, in kB: the app itself, then each module. */
const CORE_LIMIT_KB = 580;
const MODULE_LIMIT_KB = 35;

/** A built file: its compressed size, the files it needs at once and the sources it holds. */
interface BuiltFile {
  fileName: string;
  bytes: number;
  imports: readonly string[];
  modules: Record<string, { renderedLength: number }>;
}

/**
 * Fails the build when the code every visit loads first outgrows its limit, so a new module or
 * import can't slow the first page unseen. The limits are explained in docs/architecture.md.
 */
export function startupLimit(): Plugin {
  return {
    name: "broccoli-startup-limit",
    apply: "build",
    writeBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output) => output.type === "chunk");
      const entry = chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith("/index.html"));
      if (!entry) throw new Error("The build has no entry for index.html.");
      const files = chunks.map((chunk) => ({ ...chunk, bytes: gzipSync(chunk.code).length }));
      const problems = startupProblems(startupSizes(entry.fileName, files));
      if (problems.length > 0) {
        throw new Error([...problems, "Load what the first page doesn't need later."].join("\n"));
      }
    },
  };
}

/** The bytes each package adds to what the page loads at once, a file split by its sources. */
export function startupSizes(entry: string, files: readonly BuiltFile[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const { bytes, modules } of filesLoadedAtOnce(entry, files)) {
    const sources = Object.entries(modules);
    const length = sources.reduce((sum, [, { renderedLength }]) => sum + renderedLength, 0);
    for (const [id, { renderedLength }] of sources) {
      if (renderedLength === 0) continue;
      const owner = packageOf(id);
      sizes.set(owner, (sizes.get(owner) ?? 0) + (bytes * renderedLength) / length);
    }
  }
  return sizes;
}

/** What is over its limit, in words; empty when everything fits. */
export function startupProblems(sizes: ReadonlyMap<string, number>): string[] {
  const modules = [...sizes].filter(([owner]) => owner.startsWith(MODULE_PREFIX));
  const core = [...sizes].filter(([owner]) => !owner.startsWith(MODULE_PREFIX));
  const coreBytes = core.reduce((sum, [, bytes]) => sum + bytes, 0);
  const largest = core
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([owner, bytes]) => `${owner} ${kB(bytes)}`)
    .join(", ");
  return [
    ...(coreBytes > CORE_LIMIT_KB * 1000
      ? [
          `The core loads ${kB(coreBytes)} at startup; its limit is ${CORE_LIMIT_KB} kB. Largest: ${largest}.`,
        ]
      : []),
    ...modules
      .filter(([, bytes]) => bytes > MODULE_LIMIT_KB * 1000)
      .map(
        ([owner, bytes]) =>
          `${owner} loads ${kB(bytes)} at startup; its limit is ${MODULE_LIMIT_KB} kB.`,
      ),
  ];
}

function filesLoadedAtOnce(entry: string, files: readonly BuiltFile[]): BuiltFile[] {
  const byName = new Map(files.map((file) => [file.fileName, file]));
  const loaded = new Set([entry]);
  // The set grows while it is walked, which reaches every file the loaded ones import.
  for (const name of loaded) byName.get(name)?.imports.forEach((imported) => loaded.add(imported));
  return [...loaded].flatMap((name) => byName.get(name) ?? []);
}

/** The workspace package or library a source file belongs to. */
function packageOf(id: string): string {
  const library = /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1];
  if (library) return library;
  if (!id.startsWith(PACKAGES)) return "build tools";
  return `packages/${id.slice(PACKAGES.length).split("/")[0]}`;
}

function kB(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} kB`;
}

const PACKAGES = fileURLToPath(new URL("..", import.meta.url));
const MODULE_PREFIX = "packages/module-";
