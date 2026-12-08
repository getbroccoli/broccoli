import { ApplicationError } from "@broccoli/sdk";
import type { Orm, Tx } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { SandboxBuild, SandboxSlot } from "../domain";
import type { CandidateAdmission, ModulePackageCatalog } from "../ports";
import { liveBuildOf, type BuildBaseline, type LiveImage, matchesBaseline } from "./buildBaseline";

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
   * builds only with packages its own connection uploaded.
   */
  resolve(
    tx: Tx,
    ctx: SecurityContext,
    slot: SandboxSlot,
    packageIds: readonly string[],
  ): Promise<SelectedBuild>;
  /** Reuses the stored packages and retains their baseline only if it still matches live. */
  stored(
    slot: SandboxSlot,
    build: SandboxBuild,
    tested: BuildBaseline | undefined,
  ): Promise<SelectedBuild>;
  /** The packages of these digests in their order, named from live's stored rows. */
  entriesOf(db: Orm | Tx, digests: readonly string[]): Promise<BuildPackageEntry[]>;
}

export interface SelectedBuild {
  build: SandboxBuild;
  baseline: BuildBaseline;
}

export const RUN_IMAGE_CHANGED = "Broccoli has changed. Start the sandbox again.";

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
  admission,
  packages,
}: {
  admission: CandidateAdmission;
  packages: ModulePackageCatalog;
} & LiveImage): SandboxBuilds {
  const image = { release, releaseIdentity };
  const live = liveBuildOf(image);
  const builds: SandboxBuilds = {
    async resolve(tx, ctx, slot, packageIds) {
      const ids = [...new Set(packageIds)];
      if (ids.length > 0 && admission.packageUploads === false)
        await admission.requireAdmitted(slot);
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
      const sorted = usable.sort((a, b) =>
        a.module < b.module ? -1 : a.module > b.module ? 1 : 0,
      );
      if (sorted.length > 0) await admission.requireAdmitted(slot);
      return {
        build: { ...image, packages: sorted.map(({ digest }) => digest) },
        baseline: live.baseline,
      };
    },

    async stored(slot, build, tested) {
      if (build.packages.length > 0) await admission.requireAdmitted(slot);
      const baseline =
        tested && matchesBaseline(tested, live.baseline)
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
  };
  return builds;
}
