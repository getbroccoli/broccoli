import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type express from "express";

import type { AgentActivityService } from "../../../core/agentAccess";
import { NEVER_WITH_TOKEN } from "./mcpAgentToolDefinitions";
import { reaches } from "./mcpAgentTools";

/** The body of a refusal whose cause the agent already knows from the challenge. */
const UNAUTHORIZED_BODY = {
  jsonrpc: "2.0",
  error: { code: -32001, message: "Unauthorized" },
  id: null,
};

/** A tool a request calls, with the scope and the area its token must hold. */
export interface CalledTool {
  name: string;
  scope: string;
  area: string;
}

/** What refusing a call needs: who called, how Broccoli answers, and where the refusal is recorded. */
interface RefusalDeps {
  ctx: SecurityContext;
  clientId: string;
  agentTokenId: string | null;
  metadata: string;
  activity: AgentActivityService;
  logger: Logger;
  response: express.Response;
}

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
  await recordRefusal({ ...refusal, reason: "INSUFFICIENT_SCOPE" }, tool);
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
    tool,
  );
  const errorDescription = forbidden
    ? `This token cannot use ${tool.name}.`
    : `This token does not reach ${tool.area}.`;
  refuseAgentCall(refusal.response, 403, `Bearer error="insufficient_scope", ${refusal.metadata}`, {
    error: "insufficient_scope",
    error_description: errorDescription,
  });
}

async function recordRefusal(
  { ctx, clientId, agentTokenId, activity, logger, reason }: RefusalDeps & { reason: string },
  { name }: CalledTool,
): Promise<void> {
  logger.warn({ reason, userId: ctx.user?.userId, agentTokenId, tool: name }, "MCP call refused");
  await activity.recordCall(ctx, {
    clientId,
    tool: name,
    outcome: "refused_by_broccoli",
    resultCount: null,
    agentTokenId,
  });
}
