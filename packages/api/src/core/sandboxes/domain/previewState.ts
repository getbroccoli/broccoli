import type { SandboxBuild, SandboxEndReason, SandboxRunState } from "./sandboxValues";

export type PreviewState =
  | "PREVIEW_READY_TO_PUBLISH"
  | "PREVIEW_STARTING"
  | "PREVIEW_CATCHING_UP_WITH_LIVE"
  | "PREVIEW_RUN_FAILED"
  | "PREVIEW_STOPPED"
  | "PREVIEW_SAME_AS_LIVE";

interface Baseline {
  baseReleasedBuildId: string | null;
  baseBuildDigest: string | null;
}

/** What the owner sees of an agent preview, from its newest run, live's build and what it changes. */
export function previewStateOf({
  run,
  liveBuild,
  changedModules,
}: {
  run:
    | (Baseline & {
        state: SandboxRunState;
        endReason?: SandboxEndReason | null;
        build: SandboxBuild;
      })
    | null;
  liveBuild: { build: SandboxBuild; baseline: Baseline };
  changedModules: readonly string[];
}): PreviewState {
  if (!run) return "PREVIEW_STOPPED";
  if (run.state === "FAILED" || run.endReason === "FAILED") return "PREVIEW_RUN_FAILED";
  if (run.endReason === "LIVE_REVERTED") return "PREVIEW_CATCHING_UP_WITH_LIVE";
  if (run.state === "ENDED") return "PREVIEW_STOPPED";
  if (run.state !== "READY") return "PREVIEW_STARTING";
  const { baseline } = liveBuild;
  const onLiveBaseline =
    run.build.releaseIdentity === liveBuild.build.releaseIdentity &&
    run.baseBuildDigest !== null &&
    run.baseBuildDigest === baseline.baseBuildDigest &&
    run.baseReleasedBuildId === baseline.baseReleasedBuildId;
  if (!onLiveBaseline) return "PREVIEW_CATCHING_UP_WITH_LIVE";
  return changedModules.length === 0 ? "PREVIEW_SAME_AS_LIVE" : "PREVIEW_READY_TO_PUBLISH";
}
