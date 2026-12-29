import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { MigrationFailed } from "../../../core/db";
import { createFileStorageService } from "../../../core/files";
import {
  type CatalogueModule,
  type ModuleOffRow,
  moduleOffRepository,
  modulesOffOf,
} from "../../../core/moduleOff";
import { LiveBuildStartupError, readStartupLiveBuild } from "../../../core/sandboxes";
import { ModuleDefinitionInvalid } from "../../../utils";
import type { OptionalModule } from "../../optionalModule";
import { modulePackageRepository } from "../db";
import { type BuildPackage, ModulePackageRefused, type ModulePackageRefusal } from "../domain";
import { createModulePackageLoader, type LoadedModulePackages } from "./modulePackageLoader";

/**
 * The live build's modules, or those of `digests` when a supervised start chose them, with the
 * built-in `builtIn` ones first: of those, the ones that are off are left out, and so is a package
 * the loader refuses, which goes off as stopped working on this release. `catalogue` names them
 * all, those left out too.
 */
export async function loadLiveBuildPackages({
  orm,
  dataDir,
  logger,
  release,
  releaseIdentity,
  digests,
  builtIn = [],
}: StoredBuildFiles & {
  release: string;
  releaseIdentity?: string;
  digests?: readonly string[];
  builtIn?: readonly OptionalModule[];
}): Promise<LoadedModulePackages & { catalogue: CatalogueModule[] }> {
  const selection =
    digests ?? (await readStartupLiveBuild({ orm, logger, release, releaseIdentity })).packages;
  return withPackageErrors(logger, async () => {
    const stored = await storedSelection(orm, logger, selection);
    const catalogue = catalogueOf(builtIn, stored);
    const offRows = moduleOffRepository(orm);
    // The release that adds the table starts before core migrations make it: nothing is off yet.
    const recording = await offRows.exists();
    const rows = recording
      ? await currentRows(offRows, stored, release)
      : new Map<string, ModuleOffRow>();
    const offBefore = modulesOffOf(catalogue, rows);
    const loaded = await loaderOf(orm, dataDir, logger).load(
      stored.filter(({ moduleId }) => !offBefore.has(moduleId)),
      { lenient: true },
    );
    for (const refusal of loaded.refused) {
      const row = stoppedRowOf(refusal, release);
      if (recording) await offRows.save(row);
      rows.set(row.moduleId, { ...row, offAt: new Date(), notifiedAt: null });
    }
    const off = modulesOffOf(catalogue, rows);
    for (const [moduleId, state] of off) {
      const reason = "row" in state ? (state.row.reason ?? state.row.cause) : "dependency_off";
      logger.info({ moduleId, reason }, "Module left out");
    }
    return {
      ...loaded,
      modules: [...builtIn, ...loaded.modules].filter(({ definition }) => !off.has(definition.id)),
      catalogue,
    };
  });
}

function catalogueOf(
  builtIn: readonly OptionalModule[],
  stored: readonly StoredPackage[],
): CatalogueModule[] {
  return [
    ...builtIn.map(({ definition }) => ({
      moduleId: definition.id,
      origin: "built_in_module" as const,
      dependsOn: definition.dependsOn,
    })),
    ...stored.map(({ moduleId, dependsOn }) => ({
      moduleId,
      origin: "agent_built_module" as const,
      dependsOn,
    })),
  ];
}

/** The off rows, without the stopped ones of another release or another package: those may work now. */
async function currentRows(
  offRows: ReturnType<typeof moduleOffRepository>,
  stored: readonly StoredPackage[],
  release: string,
): Promise<Map<string, ModuleOffRow>> {
  const rows = await offRows.readAll();
  const stale = [...rows.values()].filter(
    (row) =>
      row.cause === "stopped_working" &&
      (row.release !== release ||
        !stored.some(({ moduleId, digest }) => digest === row.digest && moduleId === row.moduleId)),
  );
  await offRows.deleteAll(stale.map(({ moduleId }) => moduleId));
  for (const { moduleId } of stale) rows.delete(moduleId);
  return rows;
}

/**
 * Records a failed start's package as stopped working on `release`, so the next start leaves it
 * out: true when the error is one of `packages`' migrations or definition alone. Any other
 * failure is Broccoli's and records nothing.
 */
export async function recordModuleStartFailure(
  orm: Orm,
  error: unknown,
  {
    release,
    packages,
  }: { release: string; packages: readonly { moduleId: string; digest: string }[] },
): Promise<boolean> {
  const failure = startFailureOf(error);
  const failed = failure && packages.find(({ moduleId }) => moduleId === failure.moduleId);
  if (!failure || !failed) return false;
  await moduleOffRepository(orm).save({
    ...failed,
    cause: "stopped_working",
    reason: failure.reason,
    release,
    detail: failure.detail,
  });
  return true;
}

/** Lost connections, deadlocks, exhausted resources and shutdowns: the next start may pass. */
const TRANSIENT_SQL_STATE = /^(08|40|53|55|57)/;

function startFailureOf(error: unknown) {
  if (error instanceof MigrationFailed && error.moduleId !== undefined) {
    if (error.sqlState && TRANSIENT_SQL_STATE.test(error.sqlState)) return null;
    // Only PostgreSQL's answer blames the module's SQL; a lost connection has no SQLSTATE.
    if (error.reason === "JOURNAL_APPLY_FAILED" && !error.sqlState) return null;
    const detail = error.sqlState ? `${error.reason} ${error.sqlState}` : error.reason;
    return { moduleId: error.moduleId, reason: "migration_failed" as const, detail };
  }
  if (error instanceof ModuleDefinitionInvalid) {
    const moduleIds = new Set(error.problems.map(({ moduleId }) => moduleId));
    if (moduleIds.size !== 1) return null;
    return { moduleId: [...moduleIds][0]!, reason: "start_failed" as const, detail: null };
  }
  return null;
}

/**
 * Loads the exact digests chosen by the trusted startup composition, with the built-in `builtIn`
 * ones first, leaving out the modules an admin turned off. A stopped package stays in: the release
 * being checked may fix it.
 */
export async function loadStoredBuildPackages({
  orm,
  dataDir,
  logger,
  digests,
  builtIn = [],
}: StoredBuildFiles & {
  digests: readonly string[];
  builtIn?: readonly OptionalModule[];
}): Promise<LoadedModulePackages & { catalogue: CatalogueModule[] }> {
  return withPackageErrors(logger, async () => {
    const stored = await storedSelection(orm, logger, digests);
    const catalogue = catalogueOf(builtIn, stored);
    const offRows = moduleOffRepository(orm);
    const rows = (await offRows.exists())
      ? await offRows.readAll()
      : new Map<string, ModuleOffRow>();
    for (const row of rows.values()) if (row.cause === "stopped_working") rows.delete(row.moduleId);
    const off = modulesOffOf(catalogue, rows);
    const loaded = await loaderOf(orm, dataDir, logger).load(
      stored.filter(({ moduleId }) => !off.has(moduleId)),
    );
    return {
      ...loaded,
      modules: [...builtIn, ...loaded.modules].filter(({ definition }) => !off.has(definition.id)),
      catalogue,
    };
  });
}

const SDK_REFUSALS: readonly ModulePackageRefusal[] = ["SDK_RANGE_UNMET", "WEB_SDK_RANGE_UNMET"];

function stoppedRowOf(
  { moduleId, digest, reason }: ModulePackageRefused,
  release: string,
): Omit<ModuleOffRow, "offAt" | "notifiedAt"> {
  return {
    moduleId,
    cause: "stopped_working",
    reason: SDK_REFUSALS.includes(reason) ? "sdk_range_unmet" : "package_refused",
    digest,
    release,
    detail: reason,
  };
}

/** The stored package of each digest, in order; a missing one fails the start. */
async function storedSelection(
  orm: Orm,
  logger: Logger,
  digests: readonly string[],
): Promise<StoredPackage[]> {
  const rows = new Map(
    (await modulePackageRepository(orm).findByDigests(digests)).map((row) => [row.digest, row]),
  );
  return digests.map((digest) => {
    const stored = rows.get(digest);
    if (!stored) {
      logger.error({ digest, reason: "PACKAGE_MISSING" }, "Live build package unavailable");
      throw new LiveBuildStartupError("An active module package is missing from the catalog.");
    }
    return {
      moduleId: stored.module,
      version: stored.version,
      digest,
      fileId: stored.fileId,
      dependsOn: stored.manifest.dependsOn,
    };
  });
}

function loaderOf(orm: Orm, dataDir: string, logger: Logger) {
  const files = createFileStorageService();
  return createModulePackageLoader({
    dataDir,
    logger,
    readFile: async (id) => (await files.readFile(orm, id))?.content ?? null,
  });
}

/** Any failure but a refusal or a known startup error is the file store's: a Broccoli failure. */
async function withPackageErrors<Result>(logger: Logger, run: () => Promise<Result>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ModulePackageRefused || error instanceof LiveBuildStartupError) {
      throw error;
    }
    logger.error({ reason: "PACKAGE_READ_FAILED" }, "Live build package unavailable");
    throw new LiveBuildStartupError("Live module packages could not be loaded.", { cause: error });
  }
}

type StoredPackage = BuildPackage & { dependsOn: readonly string[] };

interface StoredBuildFiles {
  orm: Orm;
  dataDir: string;
  logger: Logger;
}
