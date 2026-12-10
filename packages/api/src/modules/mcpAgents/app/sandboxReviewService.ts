import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { eq } from "drizzle-orm";
import { type BeforeCommitHandler, ormOf, type Transact, type Tx } from "@getbroccoli/sdk/db";
import {
  type EmployeeDirectory,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { user } from "../../../core/auth";
import {
  type BuildApprovals,
  type ModuleBuild,
  moduleBuildsRepository,
  SANDBOX_REVIEW_RECORD_TYPE,
  type SandboxService,
} from "../../../core/sandboxes";
import type { TaskService } from "../../../core/tasks";

/** The task type of a review request, which the owner marks done. */
export const SANDBOX_REVIEW_TASK_TYPE = "sandbox_review_to_do";
/** The task type that tells the owner their agent published a version. */
export const SANDBOX_PUBLISHED_TASK_TYPE = "sandbox_version_published_to_do";

/** An agent asking the owner to review the build running in its sandbox. */
export interface SandboxReviewService {
  /**
   * Creates the owner's task to review the sandbox's ready run, described only from live's own
   * rows: the run's build, its digests and the agent's note.
   */
  requestReview(
    ctx: SecurityContext,
    input: { sandboxId: string; note?: string },
  ): Promise<{ taskId: string; published: { buildId: string; releaseId: string } | null }>;
}

export function createSandboxReviewService({
  transact,
  logger,
  sandboxes,
  tasks,
  directoryOf,
  publishing,
}: {
  transact: Transact;
  logger: Logger;
  sandboxes: Pick<SandboxService, "requestReview">;
  tasks: Pick<TaskService, "createTask" | "cancelOpenOnRecord">;
  /** The directory read in the review's transaction. */
  directoryOf: (tx: Tx) => Pick<EmployeeDirectory, "ownersEmployeeId">;
  /** Where the owner's agent publishes what it marks ready, when the owner allows it. */
  publishing?: Pick<BuildApprovals, "publishMarked">;
}): SandboxReviewService {
  return {
    async requestReview(ctx, { sandboxId, note }) {
      const { taskId, runId, buildDigest } = await transact(async (tx) => {
        const reviewed = await sandboxes.requestReview(ctx, tx, { sandboxId });
        const ownerEmployeeId = await directoryOf(tx).ownersEmployeeId();
        if (!ownerEmployeeId) {
          throw new ApplicationError(
            "CONFLICT",
            "The owner needs a person record in Broccoli to receive review requests.",
          );
        }
        // Trusted: the sandbox use case checked the agent's authority over the run.
        const system = PrincipalSecurityContext.system();
        await tasks.cancelOpenOnRecord(system, tx, {
          type: SANDBOX_REVIEW_TASK_TYPE,
          record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
          reason: "A newer version is ready to try.",
          cause: { kind: "SANDBOX_REVIEW_REQUESTED", ref: reviewed.runId },
        });
        const task = await tasks.createTask(system, tx, {
          type: SANDBOX_REVIEW_TASK_TYPE,
          title: reviewed.version
            ? `Try version ${reviewed.version} in Studio`
            : "Try the preview in Studio",
          description: descriptionOf(reviewed, note),
          assigneeEmployeeId: ownerEmployeeId,
          record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
          cause: { kind: "SANDBOX_REVIEW_REQUESTED", ref: reviewed.runId },
        });
        return { taskId: task.id, runId: reviewed.runId, buildDigest: reviewed.buildDigest };
      });
      logger.info({ sandboxId, buildDigest }, "Sandbox marked ready");
      logger.info({ taskId, sandboxId, runId }, "Sandbox review requested");
      // After the commit, so the review stands whatever the publish comes to.
      const result = await publishing?.publishMarked(ctx, { sandboxId, runId, buildDigest });
      const published = result?.created
        ? { buildId: result.attempt.id, releaseId: result.attempt.releaseId! }
        : null;
      if (published) logger.info(published, "Live restart after agent publish");
      return { taskId, published };
    },
  };
}

function descriptionOf(
  { runId, buildDigest, build }: Awaited<ReturnType<SandboxService["requestReview"]>>,
  note: string | undefined,
): string {
  return [
    ...build.packages.map(({ module, version, digest }) => `${module} ${version} (${digest})`),
    `Broccoli ${build.release}`,
    `Build ${buildDigest}`,
    `Run ${runId}`,
    ...(note ? [`Note from the agent: ${note}`] : []),
  ].join("\n");
}

interface ReviewCloserDependencies {
  logger: Logger;
  tasks: Pick<TaskService, "cancelOpenOnRecord" | "createTask">;
  directoryOf: (tx: Tx) => Pick<EmployeeDirectory, "ownersEmployeeId">;
}

/** The owner's task after their agent published for them, since nobody pressed publish. */
async function tellOwner(
  { logger, tasks, directoryOf }: ReviewCloserDependencies,
  tx: Tx,
  {
    attempt,
    sandboxId,
    buildId,
  }: { attempt: ModuleBuild | null; sandboxId: string; buildId: string },
) {
  const ownerEmployeeId = await directoryOf(tx).ownersEmployeeId();
  if (!attempt || !ownerEmployeeId) return;
  const [owner] = await ormOf(tx)
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, attempt.approvedBy));
  const task = await tasks.createTask(PrincipalSecurityContext.system(), tx, {
    type: SANDBOX_PUBLISHED_TASK_TYPE,
    title: `${owner ? `${owner.name}'s` : "Your"} agent published version ${attempt.version}`,
    description: `Your agent published ${attempt.module} ${attempt.version} from ${attempt.sandboxName}. Undo it in Studio if you didn't expect it.`,
    assigneeEmployeeId: ownerEmployeeId,
    record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
    cause: { kind: "SANDBOX_VERSION_PUBLISHED", ref: buildId },
  });
  logger.info({ taskId: task.id, sandboxId, buildId }, "Owner told of an agent's publish");
}

/**
 * Closes the owner's review task of a sandbox when a version is published from it, in the
 * publish's own transaction, so a rolled-back publish leaves the task open.
 */
export function closeReviewOnPublish(dependencies: ReviewCloserDependencies): BeforeCommitHandler {
  const { logger, tasks } = dependencies;
  return async (tx, events) => {
    for (const event of events) {
      if (event.type !== "sandboxes.version_publish_requested") continue;
      const { buildId, sandboxId, byAgent } = event.payload;
      const attempt = await moduleBuildsRepository(tx).findApproval(buildId);
      await tasks.cancelOpenOnRecord(PrincipalSecurityContext.system(), tx, {
        type: SANDBOX_REVIEW_TASK_TYPE,
        record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
        reason: attempt?.version
          ? `Version ${attempt.version} was published.`
          : "The version was published.",
        cause: { kind: "SANDBOX_VERSION_PUBLISHED", ref: buildId },
      });
      logger.info({ sandboxId, buildId }, "Sandbox review task closed");
      if (byAgent) await tellOwner(dependencies, tx, { attempt, sandboxId, buildId });
    }
  };
}
