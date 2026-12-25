import { createHash, randomBytes } from "node:crypto";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { taskDecisionTokenRepository } from "../db";
import type { Task } from "../domain";

/** Long enough to read a card and press a button; the card asks to be shown again after it. */
const DECISION_TOKEN_MS = 60 * 60 * 1000;

const CANNOT_DECIDE =
  "This card can't decide this task. Ask your agent to show it again, or open the task in Broccoli.";

/**
 * A one-time token for deciding the task on a card in the caller's connected agent, stored in `tx`
 * while the caller holds the task's lock; the caller already checked that they may see it.
 */
export async function issueDecisionToken(
  tx: Tx,
  ctx: SecurityContext,
  { task, employeeId }: { task: Task; employeeId: string },
): Promise<{ token: string; expiresAt: Date } | { token: null; expiresAt: null }> {
  if (!ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only a connected agent shows a decision card.");
  }
  requireAgentWriteScope(ctx);
  task.requireDecidableBy(employeeId);
  if (task.resultForm?.kind === "items") return { token: null, expiresAt: null };
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + DECISION_TOKEN_MS);
  // shortcut: used and expired rows stay until their task goes; a sweep job if cards become frequent.
  await taskDecisionTokenRepository(tx).insert({
    tokenHash: hashOf(token),
    taskId: task.id,
    userId: ctx.user!.userId,
    agentConnectionId: ctx.agentConnection.id,
    expiresAt,
  });
  return { token, expiresAt };
}

/**
 * Lets an agent decide as its person. A decision made on a card uses up the card's token in the
 * decision's transaction, so one that rolls back leaves it unused; any other token is refused.
 */
export async function requireAgentDecision(
  tx: Tx,
  ctx: SecurityContext,
  { taskId, decisionToken }: { taskId: string; decisionToken?: string | null },
): Promise<void> {
  const agent = ctx.agentConnection;
  if (!agent) return;
  requireAgentWriteScope(ctx);
  // An empty token is a card's broken one, not a decision without a card.
  if (decisionToken === undefined || decisionToken === null) return;
  const stored = await taskDecisionTokenRepository(tx).lockByHash(hashOf(decisionToken));
  const issuedForThis =
    stored !== null &&
    stored.usedAt === null &&
    stored.taskId === taskId &&
    stored.userId === ctx.user?.userId &&
    stored.agentConnectionId === agent.id;
  if (!issuedForThis) {
    throw new ApplicationError("FORBIDDEN", CANNOT_DECIDE);
  }
  const now = new Date();
  if (stored.expiresAt <= now) {
    throw new ApplicationError(
      "FORBIDDEN",
      "This card has expired. Ask your agent to show it again.",
    );
  }
  await taskDecisionTokenRepository(tx).markUsed(stored.id, now);
}

function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
