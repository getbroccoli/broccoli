import { expect, test } from "vitest";

import { previewStateOf } from "./previewState";
import { buildDigest } from "./sandboxNames";

const build = { release: "1.0", releaseIdentity: "sha256:" + "1".repeat(64), packages: [] };
const baseline = { baseReleasedBuildId: null, baseBuildDigest: buildDigest(build) };
const liveBuild = { ...build, build, baseline };
const run = {
  ...baseline,
  state: "READY",
  endedAt: null,
  build,
  buildDigest: buildDigest(build),
  attestedReleaseIdentity: build.releaseIdentity,
} as const;

test("shows nothing to publish when a ready preview matches live", () => {
  expect(previewStateOf({ run, liveBuild, changedModules: [] })).toBe("PREVIEW_SAME_AS_LIVE");
});

test("shows a ready preview on an old baseline catching up with live", () => {
  const nextBuild = { ...build, packages: ["sha256:" + "2".repeat(64)] };

  expect(
    previewStateOf({
      run,
      liveBuild: {
        ...nextBuild,
        build: nextBuild,
        baseline: {
          baseReleasedBuildId: "10000000-0000-4000-8000-000000000001",
          baseBuildDigest: buildDigest(nextBuild),
        },
      },
      changedModules: ["acme.example"],
    }),
  ).toBe("PREVIEW_CATCHING_UP_WITH_LIVE");
});
