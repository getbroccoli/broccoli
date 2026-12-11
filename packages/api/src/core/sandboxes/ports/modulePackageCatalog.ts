import type { Orm, Tx } from "@getbroccoli/sdk/db";

import type { PackageBudgetRefusal, SandboxBuild } from "../domain";

/** A stored module package as a build names it. */
export interface CatalogPackage {
  packageId: string;
  module: string;
  version: string;
  digest: string;
  /** The agent connection it was uploaded through. */
  viaAgentConnection: string;
}

/** The stored module packages sandboxes build with, read in the caller's `db` or `tx`. */
export interface ModulePackageCatalog {
  /** With the person who uploaded each: a package belongs to the person, not to one connection. */
  findByIds(
    db: Orm | Tx,
    packageIds: readonly string[],
  ): Promise<(CatalogPackage & { uploadedBy: string })[]>;
  /** One digest may have rows from several connections; each is returned. */
  findByDigests(db: Orm | Tx, digests: readonly string[]): Promise<CatalogPackage[]>;
  /** The stored bytes of the package with `digest`, or null when none is stored. */
  readBytes(db: Orm | Tx, digest: string): Promise<Buffer | null>;
  /** Checks the exact archives and whether the fresh build can use a trusted migration plan. */
  inspectFreshBuild(
    db: Orm,
    build: Pick<SandboxBuild, "packages" | "releaseIdentity">,
    options?: { migrationPlanSizeLimit?: number; stillCurrent?: () => Promise<boolean> },
  ): Promise<"DECLARED" | "BROWSABLE" | "SUPERSEDED" | PackageBudgetRefusal>;
  /** The newest packages, one connection's when given, with who uploaded them. */
  listNewest(
    db: Orm | Tx,
    input: { viaAgentConnection?: string; limit: number },
  ): Promise<
    (CatalogPackage & { submittedBy: { userId: string; displayName: string }; submittedAt: Date })[]
  >;
}
