import type { Logger } from "@getbroccoli/sdk";
import type express from "express";
import { rateLimit, type AugmentedRequest } from "express-rate-limit";

import type { AgentActivityService } from "../../../core/agentAccess";
import { CALLS_PER_PERSON_PER_MINUTE } from "./mcpAgentInstructions";
import { recordRateLimitedRefusal } from "./mcpAgentRefusal";
import {
  agentOf,
  agentTokenIdOf,
  type AgentLocals,
  type OfferedTools,
  toolCalledBy,
} from "./mcpAgentTools";

/** Both call limits count the calls of one minute. */
export const RATE_LIMIT_WINDOW_MS = 60_000;

/** Which limit a call ran out of. */
type LimitedBy = "person" | "address";

/** How the refusal says whom the limit counts. */
const ABOUT_CALLER: Record<LimitedBy, string> = {
  person: "for each person",
  address: "from one address",
};

/**
 * Answers a call over the limit with how long to wait before the next one, as a JSON-RPC error the
 * model reads. express-rate-limit sets `Retry-After` from the same reset time. `onLimited` runs
 * before the answer, so a refused offered call is recorded first.
 */
export function rateLimitRefusal(
  logger: Logger,
  limitedBy: LimitedBy,
  onLimited?: (request: express.Request, response: express.Response) => Promise<void>,
): express.RequestHandler {
  return async (request, response) => {
    const limited = (request as AugmentedRequest).rateLimit!;
    const retryAfterSeconds = retryAfterSecondsOf(limited.resetTime);
    logger.warn(
      { limiter: limitedBy, retryAfterSeconds, userId: userIdOf(response) },
      "MCP call rate limited",
    );
    await onLimited?.(request, response);
    response.status(429).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: `Too many Broccoli calls: at most ${limited.limit} a minute ${ABOUT_CALLER[limitedBy]}. Wait ${waitOf(retryAfterSeconds)}, then try again.`,
        data: {
          reason: "RATE_LIMITED",
          retryAfterSeconds,
          limit: limited.limit,
          windowSeconds: RATE_LIMIT_WINDOW_MS / 1000,
        },
      },
      id: jsonRpcIdOf(request.body),
    });
  };
}

/** The per-person call limit; an offered tool call over it is refused and recorded. */
export function personRateLimit(
  logger: Logger,
  activity: AgentActivityService,
  offered: OfferedTools,
): express.RequestHandler {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: CALLS_PER_PERSON_PER_MINUTE,
    keyGenerator: (_request, response) => agentOf(response).ctx.user!.userId,
    handler: rateLimitRefusal(logger, "person", async (request, response) => {
      const caller = agentOf(response);
      const tool = toolCalledBy(request.body, offered);
      if (!tool) return;
      await recordRateLimitedRefusal(
        {
          ctx: caller.ctx,
          clientId: caller.clientId,
          agentTokenId: agentTokenIdOf(caller),
          activity,
        },
        tool.name,
      );
    }),
  });
}

/** The seconds until the limit resets, at least one so a caller never reads no wait at all. */
function retryAfterSecondsOf(resetTime: Date | undefined): number {
  const resetAt = resetTime?.getTime() ?? Date.now() + RATE_LIMIT_WINDOW_MS;
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
}

/** A wait as the message says it: "1 second" never reads plural. */
function waitOf(seconds: number): string {
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

/** The request's JSON-RPC id when its body was parsed; the address limiter answers before it is. */
function jsonRpcIdOf(body: unknown): string | number | null {
  if (typeof body !== "object" || body === null) return null;
  const { id } = body as { id?: unknown };
  return typeof id === "string" || typeof id === "number" ? id : null;
}

/** The person the call acts for, once it signed in; only the person limit runs after that. */
function userIdOf(response: express.Response): string | undefined {
  return (response.locals as AgentLocals).agent?.ctx.user?.userId;
}
