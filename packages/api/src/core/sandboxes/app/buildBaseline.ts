import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { type ModuleBuild, moduleBuildsRepository } from "../db";
import { buildDigest, RELEASE_IDENTITY, type SandboxBuild } from "../domain";

export type LiveImage = Pick<SandboxBuild, "release" | "releaseIdentity">;

export interface BuildBaseline {
  baseReleasedBuildId: string | null;
  baseBuildDigest: string | null;
}

export interface EffectiveLiveBuild {
  build: SandboxBuild;
  baseline: BuildBaseline;
  confirmed: Omit<ModuleBuild, "note"> | null;
}

export class LiveBuildRefused extends ApplicationError {
  constructor(
    readonly reason:
      "AWAITING_CONFIRMATION" | "RECOVERY_REQUIRED" | "INVALID_MANIFEST" | "IMAGE_UNAVAILABLE",
    readonly buildId?: string,
  ) {
    super(reason === "IMAGE_UNAVAILABLE" ? "UNAVAILABLE" : "CONFLICT", LIVE_BUILD_REFUSALS[reason]);
  }
}

/** Before the first confirmed activation, live runs only the built-in modules. */
export function liveBuildOf(image: LiveImage): EffectiveLiveBuild {
  const build: SandboxBuild = { ...image, packages: [] };
  const baseline: BuildBaseline = {
    baseReleasedBuildId: null,
    baseBuildDigest: image.releaseIdentity === undefined ? null : buildDigest(build),
  };
  return { build, baseline, confirmed: null };
}

/** Projects the highest activation onto today's image, after verifying the stored build. */
export async function effectiveLiveBuildOf(
  db: Orm | Tx,
  image: LiveImage,
): Promise<EffectiveLiveBuild> {
  return projectEffectiveLiveBuild(image, await moduleBuildsRepository(db).latestActivation());
}

export function projectEffectiveLiveBuild(
  image: LiveImage,
  confirmed: Omit<ModuleBuild, "note"> | null,
): EffectiveLiveBuild {
  if (!confirmed) return liveBuildOf(image);
  if (confirmed.phase === "RELEASE_ACTIVATED") {
    throw new LiveBuildRefused("AWAITING_CONFIRMATION", confirmed.id);
  }
  if (confirmed.phase !== "RELEASED" || confirmed.releasedAt === null) {
    throw new LiveBuildRefused("RECOVERY_REQUIRED", confirmed.id);
  }
  const manifest = verifiedBuildOf(confirmed);
  if (
    !confirmed.releaseId ||
    confirmed.activationOrder === null ||
    confirmed.activationOrder <= 0n ||
    !(confirmed.releasedAt instanceof Date) ||
    !Number.isFinite(confirmed.releasedAt.getTime()) ||
    !manifest
  ) {
    throw new LiveBuildRefused("INVALID_MANIFEST", confirmed.id);
  }
  if (!image.releaseIdentity || !RELEASE_IDENTITY.test(image.releaseIdentity)) {
    throw new LiveBuildRefused("IMAGE_UNAVAILABLE", confirmed.id);
  }
  const build: SandboxBuild = { ...image, packages: manifest.packages };
  return {
    build,
    confirmed,
    baseline: { baseReleasedBuildId: confirmed.id, baseBuildDigest: buildDigest(build) },
  };
}

export function matchesBaseline(tested: BuildBaseline, current: BuildBaseline): boolean {
  return (
    tested.baseBuildDigest !== null &&
    tested.baseBuildDigest === current.baseBuildDigest &&
    tested.baseReleasedBuildId === current.baseReleasedBuildId
  );
}

export function keepsActiveModules(
  modules: ReadonlyMap<string, string>,
  selected: readonly string[],
  active: readonly string[],
): boolean {
  const selectedModules = new Set(selected.map((digest) => modules.get(digest)));
  return active.every((digest) => {
    const module = modules.get(digest);
    return module !== undefined && selectedModules.has(module);
  });
}

export function verifiedBuildOf(approval: Pick<ModuleBuild, "build" | "buildDigest">) {
  const validated = storedManifest.safeParse(approval.build);
  return validated.success && buildDigest(validated.data) === approval.buildDigest
    ? validated.data
    : null;
}

const storedManifest = z.object({
  release: z.string(),
  releaseIdentity: z.string().regex(RELEASE_IDENTITY),
  packages: z.array(z.string().regex(RELEASE_IDENTITY)),
});

const RECOVERY_REQUIRED = "Live’s last activation needs recovery before releasing another build.";
const LIVE_BUILD_REFUSALS = {
  AWAITING_CONFIRMATION: "Live’s last activation is awaiting confirmation.",
  RECOVERY_REQUIRED,
  INVALID_MANIFEST: RECOVERY_REQUIRED,
  IMAGE_UNAVAILABLE: "The active build requires a trusted Broccoli image.",
};
