import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Logger } from "@getbroccoli/sdk";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { satisfies } from "semver";

import { WEB_SDK_VERSION } from "../../../core/modulePackageWeb";

import type { OptionalModule } from "../../optionalModule";
import {
  checkDefinitionMatchesManifest,
  digestOf,
  MAX_BUILD_UNPACKED_BYTES,
  MAX_PACKAGE_BYTES,
  MAX_UNPACKED_BYTES,
  migrationPlanEntry,
  ModulePackageRefused,
  readPackageDeclaration,
  parseServerEntry,
  readTarArchive,
  type BuildPackage,
  type ModulePackageRefusal,
  type PackageManifest,
  type TarEntry,
} from "../domain";
import { gunzipWithin } from "../helpers";

/** The modules of a load's packages, and the staging they run from. */
export interface LoadedModulePackages {
  /** In selection order. */
  modules: OptionalModule[];
  /** The packages a lenient load left out, in selection order; empty for a strict load. */
  refused: ModulePackageRefused[];
  /** Removes this load's staging only; call it once the server composed with these modules has stopped. */
  removeStaging: () => Promise<void>;
}

/**
 * Runs module packages that are not built into the image: it checks each selected package's
 * bytes against its digest before reading them, unpacks only what the package format allows,
 * within fixed bounds, into staging this load owns, and imports no server entry until every
 * package's archive and manifest have passed. Each entry's export is checked once imported.
 */
export interface ModulePackageLoader {
  /**
   * Refuses the first package that fails with `ModulePackageRefused`, removing this load's staging.
   * A lenient load leaves such a package out and returns its refusal instead, unless its file is
   * missing: that is the file store's failure, not the package's.
   */
  load: (
    packages: readonly BuildPackage[],
    options?: { lenient: boolean },
  ) => Promise<LoadedModulePackages>;
}

export function createModulePackageLoader({
  dataDir,
  readFile,
  logger,
}: {
  dataDir: string;
  /** The bytes of a file in the file store, or null when there is none. */
  readFile: (fileId: string) => Promise<Buffer | null>;
  logger: Logger;
}): ModulePackageLoader {
  return {
    load: async (packages, { lenient } = { lenient: false }) => {
      if (packages.length === 0) return { modules: [], refused: [], removeStaging: async () => {} };
      const parent = join(dataDir, STAGING_FOLDER);
      await mkdir(parent, { recursive: true, mode: PRIVATE_FOLDER });
      // A new folder per load, so loads never share files and Node's module cache never returns another load's module.
      const staging = await mkdtemp(join(parent, "load-"));
      try {
        const refused: ModulePackageRefused[] = [];
        const refuse = (refusal: unknown) => {
          if (!lenient || !(refusal instanceof ModulePackageRefused)) throw refusal;
          // Stored bytes gone or changed are the store's failure, not the module's.
          if (STORE_FAILURES.includes(refusal.reason)) throw refusal;
          refused.push(refusal);
        };
        const modules = await loadInto(staging, packages, readFile, refuse);
        for (const { moduleId, version, digest, reason } of refused) {
          logger.warn({ moduleId, version, digest, reason }, "Module package left out");
        }
        for (const { definition } of modules) {
          const { version, digest } = packages.find(({ moduleId }) => moduleId === definition.id)!;
          logger.info({ moduleId: definition.id, version, digest }, "Module package loaded");
        }
        return { modules, refused, removeStaging: () => removeFolder(staging) };
      } catch (error) {
        await removeFolder(staging);
        throw error;
      }
    },
  };
}

const STAGING_FOLDER = "module-packages";
const STORE_FAILURES: readonly ModulePackageRefusal[] = ["PACKAGE_FILE_MISSING", "DIGEST_MISMATCH"];
const WEB_ROOT = "web";
/** A package's own built stylesheet, at a fixed path so the package format needs no key for it. */
const MODULE_STYLESHEET = "web/styles.css";
const PRIVATE_FOLDER = 0o700;
const PRIVATE_FILE = 0o600;
/** Shared with the running server, so a package's schemas and errors are the server's own classes. */
const SHARED_PACKAGES = ["@getbroccoli/sdk", "zod"];

interface StagedPackage {
  selected: BuildPackage;
  folder: string;
  manifest: PackageManifest;
  migrations?: OptionalModule["migrations"];
  /** The archive's file paths under `web/`. */
  webFiles: string[];
}

/**
 * Stages every package, one at a time, before any import, then imports them in selection order;
 * `refuse` throws a refusal, or takes it and the package is left out.
 */
async function loadInto(
  staging: string,
  packages: readonly BuildPackage[],
  readFile: (fileId: string) => Promise<Buffer | null>,
  refuse: (refusal: unknown) => void,
): Promise<OptionalModule[]> {
  const staged: StagedPackage[] = [];
  let unpackedBytes = 0;
  for (const [index, selected] of packages.entries()) {
    const folder = join(staging, `package-${index}`);
    try {
      const bytes = await readFile(selected.fileId);
      if (bytes === null) throw new ModulePackageRefused(selected, "PACKAGE_FILE_MISSING");
      const checked = readCheckedPackage(selected, bytes, MAX_BUILD_UNPACKED_BYTES - unpackedBytes);
      unpackedBytes += checked.unpackedBytes;
      staged.push({ selected, folder, ...(await stagePackage(checked, folder)) });
    } catch (error) {
      refuse(error);
    }
  }
  await linkSharedPackages(staging);
  const modules: OptionalModule[] = [];
  for (const stagedPackage of staged) {
    try {
      modules.push(await importModule(stagedPackage));
    } catch (error) {
      refuse(error);
    }
  }
  return modules;
}

/** Reads the exact archives without importing package code or making child-owned files. */
export function prepareClaimedPackageMigrations(
  packages: readonly (Omit<BuildPackage, "fileId"> & { bytes: Buffer })[],
) {
  let room = MAX_BUILD_UNPACKED_BYTES;
  const declared = packages.map((selected) => {
    const checked = readCheckedPackage(
      { ...selected, fileId: selected.digest },
      selected.bytes,
      room,
    );
    room -= checked.unpackedBytes;
    return {
      entry: migrationPlanEntry(checked.manifest, checked.migrations),
      declared: checked.manifest.migrations !== undefined,
    };
  });
  if (declared.some(({ declared }) => !declared)) return null;
  return declared.map(({ entry }) => entry);
}

/** The package's tar, only once its bytes match the selected digest and unpack within the bounds. */
function unpackChecked(selected: BuildPackage, bytes: Buffer, buildBytesLeft: number): Buffer {
  if (bytes.length > MAX_PACKAGE_BYTES) throw new ModulePackageRefused(selected, "ARCHIVE_INVALID");
  if (digestOf(bytes) !== selected.digest) {
    throw new ModulePackageRefused(selected, "DIGEST_MISMATCH");
  }
  return refuseOnError(selected, "ARCHIVE_INVALID", () =>
    gunzipWithin(bytes, Math.min(MAX_UNPACKED_BYTES, buildBytesLeft)),
  );
}

function readCheckedPackage(selected: BuildPackage, bytes: Buffer, room: number) {
  const tar = unpackChecked(selected, bytes, room);
  const entries = refuseOnError(selected, "ARCHIVE_INVALID", () => readTarArchive(tar));
  const { manifest, migrations } = refuseOnError(selected, "MANIFEST_INVALID", () =>
    readPackageDeclaration(entries),
  );
  if (manifest.id !== selected.moduleId || manifest.version !== selected.version) {
    throw new ModulePackageRefused(selected, "MANIFEST_DIFFERS_FROM_BUILD");
  }
  if (!satisfies(WEB_SDK_VERSION, manifest.webSdk)) {
    throw new ModulePackageRefused(selected, "WEB_SDK_RANGE_UNMET");
  }
  if (!satisfies(SDK_VERSION, manifest.sdk)) {
    throw new ModulePackageRefused(selected, "SDK_RANGE_UNMET");
  }
  return { entries, manifest, migrations, unpackedBytes: tar.length };
}

/** Stages existing package files while retaining the checked in-memory journal. */
async function stagePackage(
  { entries, manifest, migrations }: ReturnType<typeof readCheckedPackage>,
  folder: string,
) {
  await writeEntries(folder, entries);
  const webFiles = entries
    .filter(({ type, path }) => type === "file" && path.startsWith(`${WEB_ROOT}/`))
    .map(({ path }) => path);
  return { manifest, migrations, webFiles };
}

/** Writes the checked entries into the package's new folder, never over an existing file. */
async function writeEntries(folder: string, entries: readonly TarEntry[]): Promise<void> {
  await mkdir(folder, { mode: PRIVATE_FOLDER });
  for (const entry of entries) {
    const path = join(folder, entry.path);
    if (entry.type === "directory") {
      await mkdir(path, { recursive: true, mode: PRIVATE_FOLDER });
      continue;
    }
    await mkdir(dirname(path), { recursive: true, mode: PRIVATE_FOLDER });
    await writeFile(path, entry.content, { mode: PRIVATE_FILE, flag: "wx" });
  }
}

/** Links `node_modules` inside the load to the server's own copies; the archive cannot write there. */
async function linkSharedPackages(staging: string): Promise<void> {
  for (const name of SHARED_PACKAGES) {
    const packageJson = findPackageJSON(name, import.meta.url);
    if (packageJson === undefined) throw new Error(`The server cannot find its own ${name}.`);
    const link = join(staging, "node_modules", name);
    await mkdir(dirname(link), { recursive: true, mode: PRIVATE_FOLDER });
    await symlink(dirname(packageJson), link, "dir");
  }
}

async function importModule({
  selected,
  folder,
  manifest,
  migrations,
  webFiles,
}: StagedPackage): Promise<OptionalModule> {
  let module: OptionalModule;
  try {
    // The one import of package code, by a path this load wrote.
    const entry = (await import(
      /* @vite-ignore */ pathToFileURL(join(folder, manifest.server)).href
    )) as { default?: unknown };
    module = parseServerEntry(entry.default, folder, manifest.migrations !== undefined);
  } catch (cause) {
    throw new ModulePackageRefused(selected, "SERVER_ENTRY_INVALID", { cause });
  }
  try {
    checkDefinitionMatchesManifest(module.definition, manifest);
  } catch {
    throw new ModulePackageRefused(selected, "MANIFEST_DIFFERS_FROM_DEFINITION");
  }
  const web = { digest: selected.digest, folder, entry: manifest.web, files: webFiles };
  const stylesheet = webFiles.includes(MODULE_STYLESHEET) ? { stylesheet: MODULE_STYLESHEET } : {};
  return {
    ...module,
    migrations: manifest.migrations ? migrations : module.migrations,
    web: { ...web, ...stylesheet },
  };
}

function refuseOnError<Result>(
  selected: BuildPackage,
  reason: ModulePackageRefusal,
  step: () => Result,
): Result {
  try {
    return step();
  } catch (cause) {
    throw new ModulePackageRefused(selected, reason, { cause });
  }
}

function removeFolder(folder: string): Promise<void> {
  return rm(folder, { recursive: true, force: true });
}
