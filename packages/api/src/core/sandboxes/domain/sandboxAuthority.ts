import { ApplicationError } from "@getbroccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import type { SandboxSlot } from "../../sandboxSites";

/** What a caller does to a stored sandbox; each use case names its own. */
export const SANDBOX_ACTIONS = [
  "READ_STATUS",
  "OPEN",
  "READ_RUN",
  "STOP",
  "DELETE",
  "RESTART",
  "UPDATE",
  "RESET",
  "REQUEST_REVIEW",
] as const;
export type SandboxAction = (typeof SANDBOX_ACTIONS)[number];

/** Who a sandbox belongs to: its slot, the agent connection that created it, and its live run's. */
export interface SandboxOwnership {
  slot: SandboxSlot;
  /** The first run's connection; null for a sandbox a person started. */
  createdVia: string | null;
  /** Undefined without a live run; null for a live run a person started. */
  liveRunVia?: string | null;
}

export const SANDBOX_NOT_FOUND = "This sandbox doesn't exist.";

/**
 * Refuses an action the caller may not take on this sandbox. An agent acts, with write scope,
 * only on the agent-slot sandboxes its own connection created and on their runs it started; any
 * other is as missing as an unknown one. The owner's session reads, opens, stops and deletes an
 * agent's sandbox, but only that agent restarts or changes it.
 */
export function requireSandboxAction(
  ctx: SecurityContext,
  sandbox: SandboxOwnership,
  action: SandboxAction,
  notFound = SANDBOX_NOT_FOUND,
): void {
  requireSandboxCaller(ctx);
  const agent = ctx.agentConnection;
  if (agent) {
    const ownsRun = sandbox.liveRunVia === undefined || sandbox.liveRunVia === agent.id;
    if (
      sandbox.slot !== "AGENT" ||
      sandbox.createdVia !== agent.id ||
      (RUN_ACTIONS.has(action) && !ownsRun)
    ) {
      throw new ApplicationError("NOT_FOUND", notFound);
    }
    return;
  }
  if (sandbox.createdVia !== null && AGENT_ONLY_ACTIONS.has(action)) {
    throw new ApplicationError(
      "FORBIDDEN",
      "This is an agent's sandbox; only that agent restarts or changes it.",
    );
  }
}

/** Refuses a caller who may not work with sandboxes at all: the owner, acting as themselves, and an agent with write scope. */
export function requireSandboxCaller(ctx: SecurityContext): void {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  requireAgentWriteScope(ctx);
}

/** Actions on the live run, which an agent takes only on a run its own connection started. */
const RUN_ACTIONS: ReadonlySet<SandboxAction> = new Set([
  "OPEN",
  "READ_RUN",
  "STOP",
  "UPDATE",
  "REQUEST_REVIEW",
]);
const AGENT_ONLY_ACTIONS: ReadonlySet<SandboxAction> = new Set([
  "RESTART",
  "UPDATE",
  "RESET",
  "REQUEST_REVIEW",
]);
