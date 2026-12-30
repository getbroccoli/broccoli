import { Worker } from "node:worker_threads";

import {
  MAX_PACKAGE_BYTES,
  type ModulePackageRefusal,
  type PackageManifest,
  type StartupCode,
} from "../domain";

/** What the worker answers: the package's manifest and startup code, or why it cannot be read. */
type Refusal = { refusal: ModulePackageRefusal };
type ManifestResult = { manifest: PackageManifest; startup: StartupCode };
type MeasuredPlan = { unpackedBytes: number } & ({ encodedBytes: number } | { legacy: true });
export type ManifestReading = ManifestResult | Refusal;
export type PlanReading = MeasuredPlan | Refusal;
export type ArchiveInspection = { bytes: Uint8Array; expectedDigest?: string };

/** Reading a manifest takes milliseconds; a package that takes longer is refused. */
const READ_TIMEOUT_MS = 10_000;

/**
 * Reads an uploaded package's manifest and startup code in a worker with capped memory and a
 * timeout, so a package that unpacks too large or too slowly ends the worker, never live. It
 * unpacks within the package format's bounds and imports nothing from the package. Callers bound
 * how many run at once.
 */
export function readPackageManifest(
  bytes: Buffer,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<ManifestReading> {
  return inspect<ManifestResult>({ bytes }, timeoutMs);
}

/** Verifies the stored digest and sizes the exact declared JSON entry inside the same worker. */
export function measurePackageMigrationPlan(
  bytes: Buffer,
  expectedDigest: string,
): Promise<PlanReading> {
  return inspect<MeasuredPlan>({ bytes, expectedDigest }, READ_TIMEOUT_MS);
}

function inspect<Result>(request: ArchiveInspection, timeoutMs: number): Promise<Result | Refusal> {
  if (request.bytes.length > MAX_PACKAGE_BYTES) return Promise.resolve(UNREADABLE);
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, {
      workerData: request,
      resourceLimits: WORKER_LIMITS,
      ...SOURCE_MODE_OPTIONS,
    });
    const finish = (reading: Result | Refusal) => {
      clearTimeout(timer);
      void worker.terminate();
      resolve(reading);
    };
    const timer = setTimeout(() => finish(UNREADABLE), timeoutMs);
    worker.once("message", (reading: Result | Refusal) => finish(reading));
    worker.once("error", () => finish(UNREADABLE));
    worker.once("exit", () => finish(UNREADABLE));
  });
}

const UNREADABLE: Refusal = { refusal: "ARCHIVE_INVALID" };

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
 * hook adds `.ts` or `/index.ts`. The `development` condition reads our packages' source too, so no
 * build is needed first. The built JavaScript needs neither.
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
  ? {
      execArgv: [
        "--conditions=development",
        "--import",
        `data:text/javascript,${encodeURIComponent(SOURCE_RESOLVE_HOOK)}`,
      ],
    }
  : {};
