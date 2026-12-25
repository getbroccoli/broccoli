import { type ApplicationError, invalidInput } from "@getbroccoli/sdk";

import {
  AGENT_TOKEN_CLIENT_ID,
  type AgentActivityOutcome,
  type AgentActivityService,
} from "../../../core/agentAccess";
import type { AgentCaller } from "./mcpAgentTools";

/** The token that made a call, which its activity names; null for an OAuth connection. */
export function agentTokenIdOf({
  ctx,
  clientId,
}: Pick<AgentCaller, "ctx" | "clientId">): string | null {
  return clientId === AGENT_TOKEN_CLIENT_ID ? (ctx.agentConnection?.id ?? null) : null;
}

/** Records a tool call's outcome; only an answered call whose tool declared read-only counts as a read. */
export function activityRecorder(
  activity: AgentActivityService,
  caller: Pick<AgentCaller, "ctx" | "clientId">,
  tool: string,
  readOnly: boolean,
) {
  const { ctx, clientId } = caller;
  const agentTokenId = agentTokenIdOf(caller);
  return (outcome: AgentActivityOutcome, resultCount: number | null = null) =>
    activity.recordCall(ctx, {
      clientId,
      tool,
      outcome,
      readOnly: outcome === "answered_by_broccoli" && readOnly,
      resultCount,
      agentTokenId,
    });
}

/** Whether a refused call had a mistake the agent can correct, or asked for what it may not do. */
export function refusalOutcomeOf(code: unknown): AgentActivityOutcome {
  return code === "INVALID_INPUT" || code === "NOT_FOUND"
    ? "mistake_in_agent_call"
    : "refused_by_broccoli";
}

/**
 * A refusal's message; the generic invalid-input one gains each field's own sentence, or its code
 * without one, so the agent can explain it. A specific message, which the approval card shows as it is, stays alone.
 */
export function refusalText({
  message,
  fieldErrors,
}: Pick<ApplicationError, "message" | "fieldErrors">): string {
  if (message !== GENERIC_INVALID_INPUT) {
    return message;
  }
  return `${message} ${fieldErrors.map(({ field, code, message: reason }) => `${field}: ${reason ?? code}`).join("; ")}`;
}

const GENERIC_INVALID_INPUT = invalidInput([]).message;
