import { createHash } from "node:crypto";

import { WEB_SDK_VERSION } from "../../../core/modulePackageWeb";

/** One module package of a build, as the source Broccoli trusts names it. */
export interface BuildPackage {
  moduleId: string;
  version: string;
  /** `sha256:` and the lowercase hex SHA-256 of the package's bytes. */
  digest: string;
  /** The file in the file store that holds the package's bytes. */
  fileId: string;
}

export type ModulePackageRefusal =
  | "PACKAGE_FILE_MISSING"
  | "DIGEST_MISMATCH"
  | "ARCHIVE_INVALID"
  | "MANIFEST_INVALID"
  | "MANIFEST_DIFFERS_FROM_BUILD"
  | "MANIFEST_DIFFERS_FROM_DEFINITION"
  | "SERVER_ENTRY_INVALID"
  | "WEB_SDK_RANGE_UNMET"
  | "SDK_RANGE_UNMET";

/**
 * A selected module package that start refuses. The message names only the trusted selection,
 * never text from the archive; any `cause` stays in the process.
 */
export class ModulePackageRefused extends Error {
  readonly moduleId: string;
  readonly version: string;
  readonly digest: string;
  readonly fileId: string;
  readonly reason: ModulePackageRefusal;

  constructor(
    { moduleId, version, digest, fileId }: BuildPackage,
    reason: ModulePackageRefusal,
    options?: { cause: unknown },
  ) {
    super(
      `Module package ${moduleId} ${version} (${digest}) was refused: ${REFUSAL_PHRASES[reason]}.`,
      options,
    );
    this.name = "ModulePackageRefused";
    this.moduleId = moduleId;
    this.version = version;
    this.digest = digest;
    this.fileId = fileId;
    this.reason = reason;
  }
}

/** `sha256:` and the lowercase hex SHA-256 of exactly these bytes. */
export function digestOf(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

/** What a refusal says about a package, without any of its content. */
export function refusalPhraseOf(reason: ModulePackageRefusal): string {
  return REFUSAL_PHRASES[reason];
}

/** The manifest's path inside a package. */
export const MANIFEST_PATH = "broccoli-module.json";
/** The folders a package may hold beside its manifest. */
export const PACKAGE_ROOTS: readonly string[] = ["server", "web", "drizzle"];

/** A package's file is several times its compressed code; upload checks use the same bound. */
export const MAX_PACKAGE_BYTES = 16 * 1024 * 1024;
/** The entire encoded declared migration plan passed to the trusted process. */
export const MAX_MIGRATION_PLAN_BYTES = 16 * 1024 * 1024;
/** As for workbooks: a few megabytes of gzip can expand to gigabytes. */
export const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
/** What one start may unpack and write for all of its packages together. */
export const MAX_BUILD_UNPACKED_BYTES = 256 * 1024 * 1024;
/** A module's code, web files and migrations take tens of entries; this leaves room without unbounded headers. */
export const MAX_ENTRIES = 1000;
/** The tar name field, as the prefix field is never read. */
export const MAX_PATH_BYTES = 100;
/** Deep enough for any module's folders, shallow enough to keep staging paths short. */
export const MAX_PATH_DEPTH = 16;
/** A manifest is a few hundred bytes of JSON. */
export const MAX_MANIFEST_BYTES = 64 * 1024;

const REFUSAL_PHRASES: Record<ModulePackageRefusal, string> = {
  PACKAGE_FILE_MISSING: "its file is missing",
  DIGEST_MISMATCH: "its bytes differ from its digest",
  ARCHIVE_INVALID: "its archive is not a valid module package",
  MANIFEST_INVALID: "its manifest or declared migration files are invalid",
  MANIFEST_DIFFERS_FROM_BUILD: "its manifest differs from the build",
  MANIFEST_DIFFERS_FROM_DEFINITION: "its manifest differs from its server definition",
  SERVER_ENTRY_INVALID: "its server entry is invalid",
  WEB_SDK_RANGE_UNMET: `its web SDK range doesn't include this server's web SDK ${WEB_SDK_VERSION}`,
  // No version here: the manifest worker loads this file, and the SDK is not resolvable there.
  SDK_RANGE_UNMET: "its SDK range doesn't include this server's SDK",
};
