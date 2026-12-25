import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type express from "express";

import type { AgentActivityOutcome, AgentActivityService } from "../../../core/agentAccess";
import { NEVER_WITH_TOKEN } from "./mcpAgentToolDefinitions";
import { agentTokenIdOf } from "./callOutcome";
import { type CalledTool, reaches } from "./mcpAgentTools";

/** The body of a refusal whose cause the agent already knows from the challenge. */
const UNAUTHORIZED_BODY = {
  jsonrpc: "2.0",
  error: { code: -32001, message: "Unauthorized" },
  id: null,
};

/** What refusing a call needs: who called, how Broccoli answers, and where the refusal is recorded. */
interface RefusalDeps {
  ctx: SecurityContext;
  clientId: string;
  metadata: string;
  activity: AgentActivityService;
  logger: Logger;
  response: express.Response;
}

/** What recording a refusal needs, shared by calls refused before or by their tool. */
export type RefusalRecorder = Pick<RefusalDeps, "ctx" | "clientId" | "activity" | "logger">;

/** Whether a token's `reach` keeps it from a tool; an OAuth connection reaches every tool. */
export function unreached(reach: ReadonlySet<string> | null, tool: CalledTool): boolean {
  if (reach === null) return false;
  // A token never decides an approval, even were its area named in reach.
  return tool.area === NEVER_WITH_TOKEN || !reaches(tool.area, reach);
}

/** Answers with the challenge that tells the agent how to get a better one, and records the refusal. */
export function refuseAgentCall(
  response: express.Response,
  status: 401 | 403,
  challenge: string,
  body: object = UNAUTHORIZED_BODY,
): void {
  response.status(status).set("WWW-Authenticate", challenge).json(body);
}

/** Refuses a call whose token lacks the tool's scope, asking for a wider one. */
export async function refuseForScope({
  tool,
  ...refusal
}: RefusalDeps & { tool: CalledTool }): Promise<void> {
  await recordRefusal({ ...refusal, reason: "INSUFFICIENT_SCOPE" }, tool.name);
  // Asking for write alone would drop read from the tokens the agent gets next.
  const scope = tool.scope === "broccoli:write" ? "broccoli:read broccoli:write" : tool.scope;
  refuseAgentCall(
    refusal.response,
    403,
    `Bearer error="insufficient_scope", scope="${scope}", ${refusal.metadata}`,
  );
}

/** Refuses a call outside the token's areas, so the person's page shows the refusal. */
export async function refuseOutsideArea({
  tool,
  ...refusal
}: RefusalDeps & { tool: CalledTool }): Promise<void> {
  const forbidden = tool.area === NEVER_WITH_TOKEN;
  await recordRefusal(
    { ...refusal, reason: forbidden ? "TOOL_FORBIDDEN_WITH_TOKEN" : "OUTSIDE_TOKEN_AREA" },
    tool.name,
  );
  const errorDescription = forbidden
    ? `This token cannot use ${tool.name}.`
    : `This token does not reach ${tool.area}.`;
  refuseAgentCall(refusal.response, 403, `Bearer error="insufficient_scope", ${refusal.metadata}`, {
    error: "insufficient_scope",
    error_description: errorDescription,
  });
}

/** Records an offered call refused before its tool ran, such as for invalid arguments. */
export async function recordRefusalBeforeToolRan(
  deps: RefusalRecorder,
  toolName: string,
): Promise<void> {
  await recordRefusal(
    { ...deps, reason: "REFUSED_BEFORE_TOOL_RAN", outcome: "mistake_in_agent_call" },
    toolName,
  );
}

/** Records a refused offered call whose caller already logged why. */
export async function recordRefusedActivity(
  deps: Pick<RefusalRecorder, "ctx" | "clientId" | "activity">,
  toolName: string,
): Promise<void> {
  await writeRefusalActivity(deps, toolName, agentTokenIdOf(deps), "refused_by_broccoli");
}

async function recordRefusal(
  {
    ctx,
    clientId,
    activity,
    logger,
    reason,
    outcome = "refused_by_broccoli",
  }: RefusalRecorder & {
    reason: string;
    outcome?: AgentActivityOutcome;
  },
  toolName: string,
): Promise<void> {
  const agentTokenId = agentTokenIdOf({ ctx, clientId });
  logger.warn(
    { reason, userId: ctx.user?.userId, agentTokenId, tool: toolName },
    "MCP call refused",
  );
  await writeRefusalActivity({ ctx, clientId, activity }, toolName, agentTokenId, outcome);
}

async function writeRefusalActivity(
  { ctx, clientId, activity }: Pick<RefusalRecorder, "ctx" | "clientId" | "activity">,
  toolName: string,
  agentTokenId: string | null,
  outcome: AgentActivityOutcome,
): Promise<void> {
  await activity.recordCall(ctx, {
    clientId,
    tool: toolName,
    outcome,
    resultCount: null,
    readOnly: false,
    agentTokenId,
  });
}
