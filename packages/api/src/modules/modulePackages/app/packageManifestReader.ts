import { Worker } from "node:worker_threads";

import type { ModulePackageRefusal, PackageManifest } from "../domain";

/** What the worker answers: the package's manifest, or why it cannot be read. */
export type ManifestReading = { manifest: PackageManifest } | { refusal: ModulePackageRefusal };

/** Reading a manifest takes milliseconds; a package that takes longer is refused. */
const READ_TIMEOUT_MS = 10_000;

/**
 * Reads an uploaded package's manifest in a worker with capped memory and a timeout, so a package
 * that unpacks too large or too slowly ends the worker, never live. It unpacks within the package
 * format's bounds and imports nothing from the package. Callers bound how many run at once.
 */
export function readPackageManifest(
  bytes: Buffer,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<ManifestReading> {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, {
      workerData: bytes,
      resourceLimits: WORKER_LIMITS,
      ...SOURCE_MODE_OPTIONS,
    });
    const finish = (reading: ManifestReading) => {
      clearTimeout(timer);
      void worker.terminate();
      resolve(reading);
    };
    const timer = setTimeout(() => finish(UNREADABLE), timeoutMs);
    worker.once("message", (reading: ManifestReading) => finish(reading));
    worker.once("error", () => finish(UNREADABLE));
    worker.once("exit", () => finish(UNREADABLE));
  });
}

const UNREADABLE: ManifestReading = { refusal: "ARCHIVE_INVALID" };

// Tests run the TypeScript source; the image runs the JavaScript built next to this file.
const FROM_SOURCE = import.meta.url.endsWith(".ts");
const WORKER = new URL(
  FROM_SOURCE ? "./packageManifestWorker.ts" : "./packageManifestWorker.js",
  import.meta.url,
);
/** Room for one 64 MiB unpacked package and its entries. */
const WORKER_LIMITS = { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 };

/**
 * From source, Node strips the worker's types but cannot resolve our extensionless imports; this
 * hook adds `.ts` or `/index.ts`. The built JavaScript needs none.
 */
const SOURCE_RESOLVE_HOOK = `import { registerHooks } from "node:module";
registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context); } catch (error) {
    if (!specifier.startsWith(".") || !["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"].includes(error?.code)) throw error;
    for (const suffix of [".ts", "/index.ts"]) { try { return next(specifier + suffix, context); } catch {} }
    throw error;
  }
} });`;
const SOURCE_MODE_OPTIONS = FROM_SOURCE
  ? { execArgv: ["--import", `data:text/javascript,${encodeURIComponent(SOURCE_RESOLVE_HOOK)}`] }
  : {};
