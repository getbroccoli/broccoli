import type { Logger } from "@getbroccoli/sdk";

import type { sandboxRepository, StoredSandboxRun } from "../db";
import { SandboxRunnerImageMismatch, type SandboxBuild, type SandboxSlot } from "../domain";
import { runBuildMatchesImage } from "./sandboxBuilds";
import type { RunEnding } from "./sandboxRunEnding";

/**
 * The slot's releasing or ready run, or a preparing run with packages no runner has checked yet, if
 * its image still matches live and the claiming runner.
 */
export async function claimableRun(
  {
    runs,
    ending,
    logger,
    releaseIdentity,
  }: {
    runs: ReturnType<typeof sandboxRepository>;
    ending: RunEnding;
    logger: Logger;
    releaseIdentity?: string;
  },
  slot: SandboxSlot,
  runnerIdentity: string | undefined,
) {
  const current = await runs.findSlotRun(slot);
  if (!current || !(isServable(current) || awaitsPackageCheck(current))) return null;
  if (!runBuildMatchesImage(current.build, releaseIdentity)) {
    // `followLive` restarts a run with a baseline on the new image, so only one without is ended.
    if (current.baseBuildDigest === null) {
      logger.warn({ runId: current.id, slot }, "Sandbox run image no longer matches live");
      await ending.end(current.id, "FAILED", ["RELEASING", "READY"]);
    }
    return null;
  }
  if (!runnerMatches(current.build, releaseIdentity, runnerIdentity)) {
    logger.warn({ runId: current.id, slot }, "Sandbox runner image does not match the run");
    if (current.build.releaseIdentity) throw new SandboxRunnerImageMismatch();
    return null;
  }
  return current;
}

const isServable = (run: StoredSandboxRun) => run.state === "READY" || run.state === "RELEASING";

/** A preparing run whose packages a runner can check while live prepares its database. */
const awaitsPackageCheck = (run: StoredSandboxRun) =>
  run.state === "PREPARING" && run.build.packages.length > 0 && run.credentialHash === null;

/** Legacy runs lack approval evidence. A package run still requires matching entrypoints. */
export function runnerMatches(
  build: SandboxBuild,
  liveIdentity: string | undefined,
  runnerIdentity: string | undefined,
): boolean {
  if (build.releaseIdentity === undefined) {
    return (
      build.packages.length === 0 || (liveIdentity === undefined && runnerIdentity === undefined)
    );
  }
  return build.releaseIdentity === liveIdentity && liveIdentity === runnerIdentity;
}
