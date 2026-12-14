import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ApplicationError } from "@getbroccoli/sdk";
import type { AgentToolRun } from "@getbroccoli/sdk/agents";

import { AGENT_PUBLISH_SCOPE } from "../../../core/agentAccess";
import type { ReleaseStopRequest } from "../../../core/liveStop";
import { type BuildApprovals, PreviewChangedError } from "../../../core/sandboxes";
import type { AgentCaller } from "./mcpAgentTools";
import { SANDBOX_PUBLISH } from "./sandboxToolDefinitions";

/** What sandbox_publish needs: live's approvals, absent off live, and a stop once the answer is sent. */
interface Publishing {
  approvals?: BuildApprovals;
  stopAfterRelease?: (request: ReleaseStopRequest) => void;
}

/** Only a token that may publish lists sandbox_publish, so other agents keep asking the owner to press Publish. */
export function mayPublish(ctx: AgentCaller["ctx"]): boolean {
  return ctx.agentConnection?.scopes.has(AGENT_PUBLISH_SCOPE) === true;
}

/** `sandbox_publish`, only for a connection given the publish scope. */
export function registerPublishTool(
  server: McpServer,
  ctx: AgentCaller["ctx"],
  publishing: Publishing,
  run: AgentToolRun,
): void {
  if (!mayPublish(ctx)) return;
  const { approvals, stopAfterRelease } = publishing;
  server.registerTool("sandbox_publish", SANDBOX_PUBLISH, (input) =>
    run({
      tool: "sandbox_publish",
      answer: async () => {
        if (!approvals) throw new ApplicationError("UNAVAILABLE", "Sandboxes run only on live.");
        return publishPreview(ctx, input, { approvals, stopAfterRelease });
      },
    }),
  );
}

/** Publishes as Studio's Publish does, and stops live after the answer when the publish is new. */
async function publishPreview(
  ctx: AgentCaller["ctx"],
  input: Parameters<BuildApprovals["publishVersion"]>[1],
  { approvals, stopAfterRelease }: Required<Pick<Publishing, "approvals">> & Publishing,
) {
  const { attempt, created } = await approvals
    .publishVersion(ctx, input)
    .catch(refuseChangedPreview);
  if (!attempt.releaseId) throw new Error("Publish request has no persisted attempt");
  if (created) stopAfterRelease?.({ buildId: attempt.id, releaseId: attempt.releaseId });
  return { attemptId: attempt.releaseId, created };
}

/** Studio's wording asks a person to try the preview again; an agent is told how to call it right. */
function refuseChangedPreview(error: unknown): never {
  if (!(error instanceof PreviewChangedError)) throw error;
  throw new ApplicationError(
    "CONFLICT",
    "This preview isn't marked ready at that run and build. In sandbox_status, wait until run.state is READY; if readyDigest isn't the build you tested, call sandbox_request_review. Then pass run.runId as runId and readyDigest as buildDigest.",
  );
}
