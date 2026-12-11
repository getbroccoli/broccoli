import { randomUUID } from "node:crypto";
import { ormOf, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";

import { type ModuleBuild, moduleBuilds } from "../../src/core/sandboxes/db";
import {
  type BackupIdentity,
  buildDigest,
  type CompletedBackup,
} from "../../src/core/sandboxes/domain";
import { buildApproval, testedBuild } from "./buildApproval";
import { OWNER } from "./testSecurityContext";

export const testLiveImage = {
  release: testedBuild.release,
  releaseIdentity: testedBuild.releaseIdentity,
};

export async function seedBuildApproval(
  db: Orm | Tx,
  packages: readonly string[],
  fields: Partial<ModuleBuild> = {},
) {
  const build = fields.build ?? { ...testLiveImage, packages };
  const [row] = await ormOf(db)
    .insert(moduleBuilds)
    .values({
      ...buildApproval(build),
      approvedAt: new Date("2026-01-01T10:00:00Z"),
      ...fields,
    })
    .returning();
  return row!;
}

/** A release of a new approval on top of `previous`, or of the image's built-in build, adding `packages`. */
export function seedRequestedRelease(
  orm: Orm,
  previous: ModuleBuild | null,
  packages: readonly string[],
) {
  return seedBuildApproval(orm, [...(previous?.build.packages ?? []), ...packages], {
    releaseId: randomUUID(),
    phase: "RELEASE_REQUESTED",
    releaseRequestedBy: OWNER.user!.userId,
    releaseRequestedAt: new Date("2026-01-03T00:00:00Z"),
    baseReleasedBuildId: previous?.id ?? null,
    baseBuildDigest: previous?.buildDigest ?? buildDigest({ ...testLiveImage, packages: [] }),
  });
}

/** A release capability whose archive reads succeed for the requested identity, without real files. */
export function availableReleaseCapability(transact: Transact) {
  return {
    transact,
    refusal: () => Promise.resolve(null),
    readBackup: (identity: BackupIdentity): Promise<CompletedBackup | null> =>
      Promise.resolve({
        ...identity,
        formatVersion: 1 as const,
        archiveBytes: 1,
        archiveDigest: "sha256:" + "d".repeat(64),
      }),
  };
}

export function confirmedBuild(activationOrder = 1n) {
  return {
    phase: "RELEASED" as const,
    releaseId: randomUUID(),
    activationOrder,
    releaseRequestedAt: new Date("2026-01-02T10:00:00Z"),
    releaseRequestedBy: OWNER.user!.userId,
    releasedAt: new Date("2026-01-02T10:01:00Z"),
  };
}
