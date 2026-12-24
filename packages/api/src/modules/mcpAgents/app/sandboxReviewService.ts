import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { type BeforeCommitHandler, type Transact, type Tx } from "@getbroccoli/sdk/db";
import {
  type EmployeeDirectory,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { moduleNameOf } from "../../../core/moduleOff";
import { SANDBOX_REVIEW_RECORD_TYPE, type SandboxService } from "../../../core/sandboxes";
import type { TaskService } from "../../../core/tasks";

/** The task type of a review request, which the owner marks done. */
export const SANDBOX_REVIEW_TASK_TYPE = "sandbox_review_to_do";

/** An agent asking the owner to review the build running in its sandbox. */
export interface SandboxReviewService {
  /**
   * Creates the owner's task to review the sandbox's ready run, named after the preview and
   * described from live's own rows: the changed module's version and the agent's note.
   */
  requestReview(
    ctx: SecurityContext,
    input: { sandboxId: string; note?: string },
  ): Promise<{ taskId: string; restartingOnLiveCopy: boolean }>;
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
      const { taskId, runId, buildDigest, build, restart } = await transact(async (tx) => {
        const reviewed = await sandboxes.requestReview(ctx, tx, { sandboxId, note });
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
          reason: "A newer version is ready to preview.",
          cause: { kind: "SANDBOX_REVIEW_REQUESTED", ref: reviewed.runId },
        });
        const task = await tasks.createTask(system, tx, {
          type: SANDBOX_REVIEW_TASK_TYPE,
          title: `Try ${reviewed.name} in Studio`,
          description: descriptionOf(reviewed.change, note),
          assigneeEmployeeId: ownerEmployeeId,
          record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
          cause: { kind: "SANDBOX_REVIEW_REQUESTED", ref: reviewed.runId },
        });
        return { taskId: task.id, ...reviewed };
      });
      logger.info({ sandboxId, buildDigest }, "Sandbox marked ready");
      if (restart?.ended) logger.info(restart.ended, "Sandbox run ended");
      const restartingOnLiveCopy = restart !== null;
      logger.info(
        {
          taskId,
          sandboxId,
          runId,
          buildDigest,
          release: build.release,
          packageDigests: build.packages.map(({ digest }) => digest),
          restartingOnLiveCopy,
        },
        "Sandbox review requested",
      );
      return { taskId, restartingOnLiveCopy };
    },
  };
}

function descriptionOf(
  change: Awaited<ReturnType<SandboxService["requestReview"]>>["change"],
  note: string | undefined,
): string {
  const ready = change
    ? `Version ${change.version} of ${moduleNameOf(change.module)} is ready to try.`
    : "Your agent's changes are ready to try.";
  const summary = note && summaryLineOf(note);
  return summary ? `${ready}\nNote from the agent: ${summary}` : ready;
}

/** The note's first line that is no Markdown heading or list item; Studio shows the whole note. */
function summaryLineOf(note: string): string | undefined {
  return note
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !/^(#+|[-*•])\s/.test(line));
}

interface ReviewCloserDependencies {
  logger: Logger;
  tasks: Pick<TaskService, "cancelOpenOnRecord">;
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
      const { buildId, sandboxId, version } = event.payload;
      await tasks.cancelOpenOnRecord(PrincipalSecurityContext.system(), tx, {
        type: SANDBOX_REVIEW_TASK_TYPE,
        record: { recordType: SANDBOX_REVIEW_RECORD_TYPE, recordId: sandboxId },
        reason: `Version ${version} was published.`,
        cause: { kind: "SANDBOX_VERSION_PUBLISHED", ref: buildId },
      });
      logger.info({ sandboxId, buildId }, "Sandbox review task closed");
    }
  };
}
