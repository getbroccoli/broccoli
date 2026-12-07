import { randomUUID } from "node:crypto";
import type { Orm, Tx } from "@broccoli/sdk/db";

import { buildDigest } from "../../src/core/sandboxes";
import { type ModuleBuild, moduleBuildsRepository } from "../../src/core/sandboxes/db";
import { OWNER } from "./testSecurityContext";

export const testLiveImage = { release: "1.0", releaseIdentity: "sha256:" + "1".repeat(64) };

export function seedBuildApproval(
  db: Orm | Tx,
  packages: readonly string[],
  fields: Partial<ModuleBuild> = {},
) {
  const build = fields.build ?? { ...testLiveImage, packages };
  return moduleBuildsRepository(db).approve({
    id: randomUUID(),
    testedInRun: randomUUID(),
    build,
    buildDigest: buildDigest(build),
    baseBuildDigest: buildDigest({ ...build, packages: [] }),
    sandboxName: "Demo company",
    startingData: "DEMO_DATA",
    startedByAgent: true,
    approvedAt: new Date("2026-01-01T10:00:00Z"),
    approvedBy: OWNER.user!.userId,
    ...fields,
  });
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
