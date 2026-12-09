import type { Logger } from "@getbroccoli/sdk";

import type { sandboxRepository } from "../db";
import { SandboxRunnerImageMismatch, type SandboxBuild, type SandboxSlot } from "../domain";
import { runBuildMatchesImage } from "./sandboxBuilds";
import type { RunEnding } from "./sandboxRunEnding";

/** The slot's releasing or ready run, if its image still matches live and the claiming runner. */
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
  if (current?.state !== "READY" && current?.state !== "RELEASING") return null;
  if (!runBuildMatchesImage(current.build, releaseIdentity)) {
    logger.warn({ runId: current.id, slot }, "Sandbox run image no longer matches live");
    await ending.end(current.id, "FAILED", ["RELEASING", "READY"]);
    return null;
  }
  if (!runnerMatches(current.build, releaseIdentity, runnerIdentity)) {
    logger.warn({ runId: current.id, slot }, "Sandbox runner image does not match the run");
    if (current.build.releaseIdentity) throw new SandboxRunnerImageMismatch();
    return null;
  }
  return current;
}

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
