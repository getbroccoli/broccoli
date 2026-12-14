import { ApplicationError } from "@getbroccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import type { SandboxSlot } from "../../sandboxSites";
import { requireBuildOwner } from "./buildOwner";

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
  "PUBLISH",
] as const;
export type SandboxAction = (typeof SANDBOX_ACTIONS)[number];

/** Who a sandbox belongs to: its slot and the person whose agents use it. */
export interface SandboxOwnership {
  slot: SandboxSlot;
  createdBy: string;
}

export const SANDBOX_NOT_FOUND = "This sandbox doesn't exist.";

/**
 * Refuses an action the caller may not take on this sandbox. An agent acts, with write scope, only
 * on its person's agent-slot preview, through any of that person's connections; any other is as
 * missing as an unknown one. The owner's session reads, opens, stops, deletes and restarts an
 * agent's preview, but only an agent changes it.
 */
export function requireSandboxAction(
  ctx: SecurityContext,
  sandbox: SandboxOwnership,
  action: SandboxAction,
  notFound = SANDBOX_NOT_FOUND,
): void {
  requireSandboxCaller(ctx);
  if (ctx.agentConnection) {
    if (sandbox.slot !== "AGENT" || sandbox.createdBy !== ctx.user?.userId) {
      throw new ApplicationError("NOT_FOUND", notFound);
    }
    return;
  }
  if (AGENT_ONLY_ACTIONS.has(action)) {
    throw new ApplicationError(
      "FORBIDDEN",
      "This is an agent's sandbox; only that agent changes it.",
    );
  }
  if (action === "RESTART") requireBuildOwner(ctx, OWNER_RESTART_REFUSAL);
}

/** Whose sandboxes the caller sees: an agent only its person's, a person's session every one. */
export function sandboxesShownTo(ctx: SecurityContext): { createdBy?: string } {
  if (!ctx.agentConnection) return {};
  if (!ctx.user) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
  return { createdBy: ctx.user.userId };
}

export const OWNER_RESTART_REFUSAL = "Only the owner can restart a preview.";

/** Refuses a caller who may not work with sandboxes at all: the owner, acting as themselves, and an agent with write scope. */
export function requireSandboxCaller(ctx: SecurityContext): void {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  requireAgentWriteScope(ctx);
}

const AGENT_ONLY_ACTIONS: ReadonlySet<SandboxAction> = new Set([
  "UPDATE",
  "RESET",
  "REQUEST_REVIEW",
]);
