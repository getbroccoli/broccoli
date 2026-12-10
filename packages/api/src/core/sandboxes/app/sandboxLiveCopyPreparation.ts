import type { Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";

import { createInstanceService } from "../../instance";
import { LiveCopyFailure, type LiveCopier } from "../ports";

/** Below the prepare job's expiry (1200 s), so a hung dump fails the run instead of holding the job. */
const COPY_TIMEOUT_MS = 15 * 60_000;

/** Why a copy of live may not be made now: the switch, the creator's ownership, or the installation. */
export async function copyRefusal(
  { copyLive }: { copyLive?: LiveCopier },
  tx: Tx,
  creatorId: string,
  liveCopyOn: boolean,
): Promise<"SWITCH_OFF" | "CREATOR_NOT_OWNER" | "UNAVAILABLE" | null> {
  if (!liveCopyOn) return "SWITCH_OFF";
  if (!copyLive) return "UNAVAILABLE";
  const { ownerUserId } = await createInstanceService().readInstance(tx);
  return ownerUserId === creatorId ? null : "CREATOR_NOT_OWNER";
}

/** Copies live into the opened database; a failed or oversized copy fails the run. */
export async function copyLiveInto(
  {
    copyLive,
    logger,
    sizeLimit,
    clock,
  }: { copyLive: LiveCopier; logger: Logger; sizeLimit: number; clock: () => Date },
  {
    runId,
    generation,
    databaseUrl,
    opened,
  }: {
    runId: string;
    generation: string;
    databaseUrl: string;
    opened: { sandbox: { id: string } };
  },
): Promise<"COPIED" | "FAILED"> {
  const sandboxId = opened.sandbox.id;
  const startedAt = clock().getTime();
  try {
    const { bytes } = await copyLive({
      targetUrl: databaseUrl,
      signal: AbortSignal.timeout(COPY_TIMEOUT_MS),
    });
    if (bytes > sizeLimit) {
      logger.warn(
        { sandboxId, runId, bytes, limitBytes: sizeLimit },
        "Sandbox copy over size limit",
      );
      return "FAILED";
    }
    const durationMs = clock().getTime() - startedAt;
    logger.info({ sandboxId, runId, generation, bytes, durationMs }, "Sandbox live copy made");
    return "COPIED";
  } catch (error) {
    const failure = error instanceof LiveCopyFailure ? error : null;
    const errorName = failure ? undefined : (error as Error).name;
    logger.warn(
      { sandboxId, runId, step: failure?.step, exitCode: failure?.exitCode, name: errorName },
      "Sandbox live copy failed",
    );
    return "FAILED";
  }
}
