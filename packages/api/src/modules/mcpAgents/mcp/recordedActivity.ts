import type { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Logger } from "@getbroccoli/sdk";

import type { AgentActivityService } from "../../../core/agentAccess";
import { type RefusalRecorder, recordRefusalBeforeToolRan } from "./mcpAgentRefusal";
import type { CalledTool } from "./mcpAgentTools";

/** Finishes recording the call's outcome before its answer leaves, so the person's page never reads ahead. */
export function finishCallActivityBeforeAnswer(
  transport: StreamableHTTPServerTransport,
  tool: CalledTool | null,
  recorded: RecordedActivity,
  refusal: Omit<RefusalRecorder, "activity">,
): void {
  const send = transport.send.bind(transport);
  transport.send = async (message, options) => {
    await recorded.finish(message, tool, refusal);
    return send(message, options);
  };
}

interface RecordedActivity {
  activity: AgentActivityService;
  finish: (
    message: unknown,
    tool: CalledTool | null,
    refusal: Omit<RefusalRecorder, "activity">,
  ) => Promise<void>;
}

interface PendingAnswer {
  ctx: Parameters<AgentActivityService["recordCall"]>[0];
  call: Parameters<AgentActivityService["recordCall"]>[1];
}

/**
 * Wraps activity recording so an answer is recorded only once the SDK has accepted its output,
 * and a refused call that recorded nothing gets its refusal row.
 */
export function recordedActivity(activity: AgentActivityService, logger: Logger): RecordedActivity {
  let wasRecorded = false;
  let pending: PendingAnswer | null = null;
  return {
    activity: {
      ...activity,
      recordCall: (ctx, call) => {
        if (call.outcome === "answered_by_broccoli") {
          pending = { ctx, call };
          return Promise.resolve();
        }
        wasRecorded = true;
        return activity.recordCall(ctx, call);
      },
    },
    finish: async (message, tool, refusal) => {
      if (!isResponseMessage(message)) return;
      const failed = toolAnswerFailed(message);
      if (pending) {
        const { ctx, call } = pending;
        pending = null;
        wasRecorded = true;
        if (failed) {
          // Only identifiers: an output validation message may carry module values.
          logger.error({ tool: call.tool, userId: ctx.user?.userId }, "MCP tool failed");
          await activity.recordCall(ctx, {
            ...call,
            outcome: "failed_in_broccoli",
            resultCount: null,
            readOnly: false,
          });
        } else {
          await activity.recordCall(ctx, call);
        }
        return;
      }
      if (tool && !wasRecorded) {
        wasRecorded = true;
        await recordRefusalBeforeToolRan({ ...refusal, activity }, tool.name);
      }
    },
  };
}

function isResponseMessage(message: unknown): boolean {
  return (
    typeof message === "object" && message !== null && ("result" in message || "error" in message)
  );
}

function toolAnswerFailed(message: unknown): boolean {
  if (typeof message !== "object" || message === null) return false;
  const { result, error } = message as { result?: { isError?: unknown }; error?: unknown };
  return error !== undefined || result?.isError === true;
}
