import { ApplicationError } from "@broccoli/sdk";
import type { Orm, Tx } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { SandboxBuild, SandboxSlot } from "../domain";
import type { CandidateAdmission, ModulePackageCatalog } from "../ports";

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
    ctx: SecurityContext,
    slot: SandboxSlot,
    packageIds: readonly string[],
  ): Promise<SandboxBuild>;
  /** The build once the slot may run it: only a build with packages asks the admission seam. */
  admitted(slot: SandboxSlot, build: SandboxBuild): Promise<SandboxBuild>;
  /** The packages of these digests in their order, named from live's stored rows. */
  entriesOf(db: Orm | Tx, digests: readonly string[]): Promise<BuildPackageEntry[]>;
}

export function createSandboxBuilds({
  orm,
  release,
  admission,
  packages,
}: {
  orm: Orm;
  release: string;
  admission: CandidateAdmission;
  packages: ModulePackageCatalog;
}): SandboxBuilds {
  const builds: SandboxBuilds = {
    async resolve(ctx, slot, packageIds) {
      const ids = [...new Set(packageIds)];
      const usable = (await packages.findByIds(orm, ids)).filter(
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
      return builds.admitted(slot, { release, packages: sorted.map(({ digest }) => digest) });
    },

    async admitted(slot, build) {
      if (build.packages.length > 0) await admission.requireAdmitted(slot);
      return build;
    },

    async entriesOf(db, digests) {
      const rows = await packages.findByDigests(db, digests);
      return digests.map((digest) => {
        // Package rows are never deleted, so every digest a build names has one.
        const { module, version } = rows.find((each) => each.digest === digest)!;
        return { module, version, digest };
      });
    },
  };
  return builds;
}
