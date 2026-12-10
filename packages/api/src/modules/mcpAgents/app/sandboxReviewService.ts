import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { BeforeCommitHandler, Transact, Tx } from "@getbroccoli/sdk/db";
import {
  type EmployeeDirectory,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  moduleBuildsRepository,
  SANDBOX_REVIEW_RECORD_TYPE,
  type SandboxService,
} from "../../../core/sandboxes";
import type { TaskService } from "../../../core/tasks";

/** The task type of a review request, which the owner marks done. */
export const SANDBOX_REVIEW_TASK_TYPE = "sandbox_review_to_do";

/** An agent asking the owner to review the build running in its sandbox. */
export interface SandboxReviewService {
  /**
   * Creates the owner's task to review the sandbox's ready run, described only from live's own
   * rows: the run's build, its digests and the agent's note.
   */
  requestReview(
    ctx: SecurityContext,
    input: { sandboxId: string; note?: string },
  ): Promise<{ taskId: string }>;
}

export function createSandboxReviewService({
  transact,
  logger,
  sandboxes,
  tasks,
  directoryOf,
}: {
  transact: Transact;
  logger: Logger;
  sandboxes: Pick<SandboxService, "requestReview">;
  tasks: Pick<TaskService, "createTask" | "cancelOpenOnRecord">;
  /** The directory read in the review's transaction. */
  directoryOf: (tx: Tx) => Pick<EmployeeDirectory, "ownersEmployeeId">;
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
      return { taskId };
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

/**
 * Closes the owner's review task of a sandbox when a version is published from it, in the
 * publish's own transaction, so a rolled-back publish leaves the task open.
 */
export function closeReviewOnPublish({
  logger,
  tasks,
}: {
  logger: Logger;
  tasks: Pick<TaskService, "cancelOpenOnRecord">;
}): BeforeCommitHandler {
  return async (tx, events) => {
    for (const event of events) {
      if (event.type !== "sandboxes.version_publish_requested") continue;
      const { buildId, sandboxId } = event.payload;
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
    }
  };
}
