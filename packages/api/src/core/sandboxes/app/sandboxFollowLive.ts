import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository, type StoredSandboxRun } from "../db";
import {
  effectiveLiveBuildOf,
  LiveBuildRefused,
  type EffectiveLiveBuild,
  type LiveImage,
  matchesBaseline,
} from "./buildBaseline";
import { runBuildMatchesImage } from "./sandboxBuilds";
import type { SandboxStarts } from "./sandboxStarts";

/** Keeps agent previews on live's current baseline. */
export interface SandboxFollowLive {
  /**
   * Job `sandboxes.followLive`: restarts each agent preview whose run is live, or ended by an undo,
   * on live's new build with the same packages, and each whose kept test data hit a changed
   * migration, on a fresh database; system only.
   */
  followLive(ctx: SecurityContext): Promise<void>;
}

export function createSandboxFollowLive({
  orm,
  logger,
  release,
  releaseIdentity,
  starts,
}: LiveImage & { orm: Orm; logger: Logger; starts: SandboxStarts }): SandboxFollowLive {
  return {
    async followLive(ctx) {
      ctx.requireSystem();
      const runs = sandboxRepository(orm);
      let live: EffectiveLiveBuild;
      try {
        live = await effectiveLiveBuildOf(orm, { release, releaseIdentity });
      } catch (error) {
        // A release being activated or recovered: the next minute follows its outcome.
        if (error instanceof LiveBuildRefused) return;
        throw error;
      }
      const agentIds = (await runs.listSandboxes({})).map(({ id }) => id);
      for (const run of await runs.findCurrentRuns(agentIds)) {
        // A running preview without a baseline cannot be matched to live; an ended one always restarts.
        if (
          !followsLive(run) ||
          (run.endedAt === null &&
            (run.baseBuildDigest === null || isOnLive(run, live, releaseIdentity)))
        )
          continue;
        const sandboxId = run.sandboxId;
        try {
          const started = await starts.startStored(ctx, {
            sandboxId,
            replaceRunId: run.endedAt ? undefined : run.id,
            rebase: true,
          });
          logger.info(
            { sandboxId, previousRunId: run.id, runId: started.runId },
            keptMigrationChanged(run)
              ? "Preview restarted on fresh data after a migration changed"
              : "Preview restarted after live changed",
          );
        } catch (error) {
          // The agent replaced the run meanwhile, or the start is refused; the next minute decides again.
          if (!(error instanceof ApplicationError)) throw error;
          logger.info({ sandboxId, code: error.code }, "Preview follow skipped");
        }
      }
    },
  };
}

/**
 * A running preview, one an undo ended, or one whose kept database had a migration that changed; a
 * stopped or otherwise failed one waits for Preview.
 */
function followsLive(run: StoredSandboxRun) {
  return run.endedAt === null || run.endReason === "LIVE_REVERTED" || keptMigrationChanged(run);
}

/** The run kept its preview's test data, and a migration that data had applied changed. */
function keptMigrationChanged(run: StoredSandboxRun) {
  return (
    run.startingDatabase === "KEPT_DATABASE" &&
    run.migrations?.releaseStep === "APPLIED_MIGRATION_DIFFERS"
  );
}

function isOnLive(run: StoredSandboxRun, live: EffectiveLiveBuild, identity: string | undefined) {
  return runBuildMatchesImage(run.build, identity) && matchesBaseline(run, live.baseline);
}
