import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { StoredSandbox } from "../db";
import {
  changedModules,
  fixedOriginOwnSite,
  slotLabel,
  type SandboxBuild,
  type SandboxSlot,
  type SlotSites,
} from "../domain";
import type { CandidateAdmission, CatalogPackage, ModulePackageCatalog } from "../ports";
import {
  type BuildBaseline,
  effectiveLiveBuildOf,
  keepsActiveModules,
  type LiveImage,
  matchesBaseline,
} from "./buildBaseline";

/** A module package of a build, as live stored it. */
export interface BuildPackageEntry {
  module: string;
  version: string;
  digest: string;
}

/** The builds a sandbox may run: live's release plus stored packages the slot admits. */
export interface SandboxBuilds {
  /**
   * The caller's package ids as a build on live's release, digests sorted by module id; an agent
   * builds only with packages its own connection uploaded, changing one module at most.
   */
  resolve(
    tx: Tx,
    ctx: SecurityContext,
    slot: SandboxSlot,
    packageIds: readonly string[],
  ): Promise<SelectedBuild>;
  /**
   * Reuses the stored packages and retains their baseline only if it still matches live; with
   * `rebase`, takes live's current baseline whenever the packages keep live's active modules.
   */
  stored(
    db: Orm | Tx,
    sandbox: Pick<StoredSandbox, "slot" | "build">,
    tested: BuildBaseline | undefined,
    rebase?: boolean,
  ): Promise<SelectedBuild>;
  /** The packages of these digests in their order, named from live's stored rows. */
  entriesOf(db: Orm | Tx, digests: readonly string[]): Promise<BuildPackageEntry[]>;
  /** False for a fixed slot origin on live's site, or before live has its origin; such a slot refuses candidates. */
  apartFromLive(slot: SandboxSlot): Promise<boolean>;
}

export interface SelectedBuild {
  build: SandboxBuild;
  baseline: BuildBaseline;
}

export const RUN_IMAGE_CHANGED = "Broccoli has changed. Start the sandbox again.";

interface CandidateSites {
  admission: CandidateAdmission;
  slotSites?: SlotSites;
  managedOrigin?: () => Promise<string | null>;
}

/** Image-bound runs must match live, and a packaged live cannot adopt an unbound package run. */
export function runBuildMatchesImage(build: SandboxBuild, liveIdentity: string | undefined) {
  return (
    build.releaseIdentity === liveIdentity ||
    (build.releaseIdentity === undefined && build.packages.length === 0)
  );
}

export function createSandboxBuilds({
  release,
  releaseIdentity,
  packages,
  logger,
  ...candidates
}: { packages: ModulePackageCatalog; logger: Logger } & CandidateSites & LiveImage): SandboxBuilds {
  const image = { release, releaseIdentity };
  const builds: SandboxBuilds = {
    async resolve(tx, ctx, slot, packageIds) {
      const ids = [...new Set(packageIds)];
      if (ids.length > 0 && candidates.admission.packageUploads === false)
        await requireAdmitted(candidates, slot);
      const usable = (await packages.findByIds(tx, ids)).filter(
        ({ viaAgentConnection }) =>
          !ctx.agentConnection || viaAgentConnection === ctx.agentConnection.id,
      );
      if (usable.length !== ids.length) {
        throw new ApplicationError("NOT_FOUND", "Upload this package first.");
      }
      const modules = usable.map(({ module }) => module);
      if (new Set(modules).size !== modules.length) {
        throw new ApplicationError("INVALID_INPUT", "A build runs one version of each module.");
      }
      const live = await effectiveLiveBuildOf(tx, image);
      const selected = await inheritedPackages(tx, packages, live.build.packages);
      const inherited = [...selected.values()];
      for (const candidate of usable) selected.set(candidate.module, candidate);
      const changedModuleCount = changedModules(inherited, [...selected.values()]).length;
      if (changedModuleCount > 1) {
        logger.info({ changedModuleCount }, "Sandbox build refused");
        throw new ApplicationError("INVALID_INPUT", "Put all changes in one module.");
      }
      const sorted = [...selected.values()].sort((a, b) =>
        a.module < b.module ? -1 : a.module > b.module ? 1 : 0,
      );
      if (sorted.length > 0) await requireAdmitted(candidates, slot);
      return {
        build: { ...image, packages: sorted.map(({ digest }) => digest) },
        baseline: live.baseline,
      };
    },

    async stored(db, { slot, build }, tested, rebase = false) {
      if (build.packages.length > 0) await requireAdmitted(candidates, slot);
      const live = await effectiveLiveBuildOf(db, image);
      const baseline =
        (rebase || (tested && matchesBaseline(tested, live.baseline))) &&
        (await keepsActivePackages(db, packages, build.packages, live.build.packages))
          ? live.baseline
          : {
              baseReleasedBuildId: null,
              baseBuildDigest: null,
            };
      const selected =
        releaseIdentity === undefined ? build : { ...image, packages: build.packages };
      return { build: selected, baseline };
    },

    async entriesOf(db, digests) {
      const rows = await packages.findByDigests(db, digests);
      return digests.map((digest) => {
        const row = rows.find((each) => each.digest === digest);
        if (!row)
          throw new ApplicationError("UNAVAILABLE", "A module package in this build is missing.");
        const { module, version } = row;
        return { module, version, digest };
      });
    },

    apartFromLive: (slot) => apartFromLive(candidates, slot),
  };
  return builds;
}

async function inheritedPackages(
  db: Orm | Tx,
  packages: ModulePackageCatalog,
  active: readonly string[],
): Promise<Map<string, CatalogPackage>> {
  const rows = new Map((await packages.findByDigests(db, active)).map((row) => [row.digest, row]));
  const selected = new Map<string, CatalogPackage>();
  for (const digest of active) {
    const row = rows.get(digest);
    if (!row || selected.has(row.module)) {
      throw new ApplicationError("UNAVAILABLE", "Live’s module packages are incomplete.");
    }
    selected.set(row.module, row);
  }
  return selected;
}

async function keepsActivePackages(
  db: Orm | Tx,
  packages: ModulePackageCatalog,
  selected: readonly string[],
  active: readonly string[],
) {
  if (active.length === 0) return true;
  const rows = await packages.findByDigests(db, [...selected, ...active]);
  return keepsActiveModules(
    new Map(rows.map(({ digest, module }) => [digest, module])),
    selected,
    active,
  );
}

async function requireAdmitted(candidates: CandidateSites, slot: SandboxSlot): Promise<void> {
  await candidates.admission.requireAdmitted(slot);
  if (await apartFromLive(candidates, slot)) return;
  throw new ApplicationError(
    "UNAVAILABLE",
    `Candidate packages need the ${slotLabel(slot)} slot on a site apart from live's.`,
  );
}

/** A fixed slot origin on live's site would share live's cookies and storage with a candidate. */
async function apartFromLive(
  { slotSites = {}, managedOrigin }: CandidateSites,
  slot: SandboxSlot,
): Promise<boolean> {
  const site = slotSites[slot];
  if (!site || !("fixedOrigin" in site)) return true;
  const liveOrigin = await managedOrigin?.();
  return liveOrigin ? fixedOriginOwnSite(site.fixedOrigin, liveOrigin) : false;
}
