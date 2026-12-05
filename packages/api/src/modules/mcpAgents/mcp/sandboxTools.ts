import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApplicationError, invalidInput } from "@broccoli/sdk";
import type { AgentToolRun } from "@broccoli/sdk/agents";

import { type SandboxService, type SandboxStatus, SandboxSlotBusy } from "../../../core/sandboxes";
import type { ModulePackageService } from "../../modulePackages";
import type { SandboxReviewService } from "../app";
import type { AgentCaller } from "./mcpAgentTools";
import {
  SANDBOX_REQUEST_REVIEW,
  SANDBOX_RESET,
  SANDBOX_START,
  SANDBOX_STATUS,
  SANDBOX_STOP,
  SANDBOX_SUBMIT_CANDIDATE,
  SANDBOX_UPDATE,
} from "./sandboxToolDefinitions";

/** What the sandbox tools call: live's sandboxes, the package uploads and review requests. */
export interface SandboxTools {
  sandboxes: SandboxService;
  packages: ModulePackageService;
  review: SandboxReviewService;
}

/** Adds the sandbox tools, each acting as the person behind `caller` and recording its call. */
export function registerSandboxTools(
  server: McpServer,
  { ctx, clientId, origin }: AgentCaller,
  { sandboxes, packages, review }: SandboxTools,
  run: AgentToolRun,
): void {
  server.registerTool("sandbox_submit_candidate", SANDBOX_SUBMIT_CANDIDATE, () =>
    run({
      tool: "sandbox_submit_candidate",
      answer: () => packages.issueUploadLink(ctx, { origin, clientId }),
    }),
  );
  server.registerTool("sandbox_start", SANDBOX_START, (input) =>
    run({
      tool: "sandbox_start",
      answer: () => offeringReplacement(() => startOf(sandboxes, ctx, input)),
    }),
  );
  server.registerTool("sandbox_update", SANDBOX_UPDATE, (input) =>
    run({ tool: "sandbox_update", answer: () => sandboxes.update(ctx, input) }),
  );
  server.registerTool("sandbox_reset", SANDBOX_RESET, (input) =>
    run({ tool: "sandbox_reset", answer: () => sandboxes.reset(ctx, input) }),
  );
  server.registerTool("sandbox_stop", SANDBOX_STOP, (input) =>
    run({
      tool: "sandbox_stop",
      answer: async () => {
        await sandboxes.stop(ctx, input);
        return {};
      },
    }),
  );
  server.registerTool("sandbox_status", SANDBOX_STATUS, (input) =>
    run({
      tool: "sandbox_status",
      answer: async () => ({
        sandboxes: (await sandboxes.status(ctx, input)).sandboxes.map(statusAnswerOf),
      }),
      countOf: ({ sandboxes: shown }) => shown.length,
    }),
  );
  server.registerTool("sandbox_request_review", SANDBOX_REQUEST_REVIEW, (input) =>
    run({ tool: "sandbox_request_review", answer: () => review.requestReview(ctx, input) }),
  );
}

/** A new sandbox from a name and packages, or a stored one by its id. */
function startOf(
  sandboxes: SandboxService,
  ctx: AgentCaller["ctx"],
  {
    name,
    packageIds,
    sandboxId,
    replaceRunId,
  }: { name?: string; packageIds?: string[]; sandboxId?: string; replaceRunId?: string },
) {
  if (sandboxId !== undefined) {
    if (name !== undefined) throw invalidInput([{ field: "name", code: "not_with_sandbox_id" }]);
    return sandboxes.startStored(ctx, { sandboxId, packageIds, replaceRunId });
  }
  if (name === undefined || packageIds === undefined) {
    throw invalidInput([
      ...(name === undefined ? [{ field: "name", code: "required" }] : []),
      ...(packageIds === undefined ? [{ field: "packageIds", code: "required" }] : []),
    ]);
  }
  return sandboxes.start(ctx, {
    name,
    slot: "AGENT",
    startingData: "DEMO_DATA",
    packageIds,
    replaceRunId,
  });
}

/** Adds the running run's id to a busy-slot refusal when the caller may replace it. */
async function offeringReplacement<T>(start: () => Promise<T>): Promise<T> {
  try {
    return await start();
  } catch (error) {
    if (error instanceof SandboxSlotBusy && error.runningRunId) {
      throw new ApplicationError(
        "CONFLICT",
        `${error.message} To replace it, call sandbox_start again with replaceRunId ${error.runningRunId}.`,
      );
    }
    throw error;
  }
}

function statusAnswerOf(status: SandboxStatus) {
  const { run } = status;
  return {
    ...status,
    lastUsedAt: status.lastUsedAt.toISOString(),
    run: run && {
      ...run,
      startedAt: run.startedAt.toISOString(),
      endedAt: run.endedAt?.toISOString() ?? null,
    },
  };
}
