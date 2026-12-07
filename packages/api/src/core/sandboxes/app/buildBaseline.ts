import { z } from "zod";
import { ApplicationError } from "@broccoli/sdk";

import type { ModuleBuild } from "../db";
import { buildDigest, RELEASE_IDENTITY, type SandboxBuild } from "../domain";

export type LiveImage = Pick<SandboxBuild, "release" | "releaseIdentity">;

export interface BuildBaseline {
  baseReleasedBuildId: string | null;
  baseBuildDigest: string | null;
}

/** Live runs the built-in modules. The baseline binds them to the packaged image. */
export function liveBuildOf(image: LiveImage) {
  const build: SandboxBuild = { ...image, packages: [] };
  const baseline: BuildBaseline = {
    baseReleasedBuildId: null,
    baseBuildDigest: image.releaseIdentity === undefined ? null : buildDigest(build),
  };
  return { build, baseline };
}

export function matchesBaseline(tested: BuildBaseline, current: BuildBaseline): boolean {
  return (
    tested.baseBuildDigest !== null &&
    tested.baseBuildDigest === current.baseBuildDigest &&
    tested.baseReleasedBuildId === current.baseReleasedBuildId
  );
}

export function requireCurrentRelease(
  approved: ModuleBuild,
  latest: ModuleBuild | null,
  live: ReturnType<typeof liveBuildOf>,
) {
  if (latest?.phase === "RELEASE_ACTIVATED") {
    throw new ApplicationError("CONFLICT", "Live’s last activation is awaiting confirmation.");
  }
  const predecessor = latest ? verifiedBuildOf(latest) : null;
  if (
    latest &&
    (latest.phase !== "RELEASED" ||
      !latest.releaseId ||
      latest.activationOrder === null ||
      latest.activationOrder <= 0n ||
      !(latest.releasedAt instanceof Date) ||
      !Number.isFinite(latest.releasedAt.getTime()) ||
      !predecessor)
  ) {
    throw new ApplicationError(
      "CONFLICT",
      "Live’s last activation needs recovery before releasing another build.",
    );
  }
  const baseline =
    latest && predecessor
      ? {
          baseReleasedBuildId: latest.id,
          baseBuildDigest: buildDigest({ ...live.build, packages: predecessor.packages }),
        }
      : live.baseline;
  const target = verifiedBuildOf(approved);
  if (!target) {
    throw new ApplicationError(
      "CONFLICT",
      "This approval doesn’t match the build it records. Run a new sandbox test and approve that build.",
    );
  }
  if (
    target.releaseIdentity !== live.build.releaseIdentity ||
    !matchesBaseline(approved, baseline)
  ) {
    throw new ApplicationError(
      "CONFLICT",
      "Live’s build has changed. Run and approve the build again.",
    );
  }
}

function verifiedBuildOf(approval: Pick<ModuleBuild, "build" | "buildDigest">) {
  const validated = storedBuild.safeParse(approval.build);
  return validated.success && buildDigest(validated.data) === approval.buildDigest
    ? validated.data
    : null;
}

const storedBuild = z.object({
  release: z.string(),
  releaseIdentity: z.string().regex(RELEASE_IDENTITY),
  packages: z.array(z.string().regex(RELEASE_IDENTITY)),
});
