import { buildDigest, type SandboxBuild } from "../domain";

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
