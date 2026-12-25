import { ApplicationError } from "@getbroccoli/sdk";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import type { SandboxSlot } from "../../sandboxSites";
import { requireBuildOwner } from "./buildOwner";

/** What a caller does to a stored sandbox; each use case names its own. */
export type SandboxAction =
  | "READ_STATUS"
  | "OPEN"
  | "READ_RUN"
  | "STOP"
  | "DELETE"
  | "RESTART"
  | "UPDATE"
  | "RESET"
  | "REQUEST_REVIEW"
  | "PUBLISH";

/** Who a sandbox belongs to: its slot and the person whose agents use it. */
export interface SandboxOwnership {
  slot: SandboxSlot;
  createdBy: string;
}

export const SANDBOX_NOT_FOUND = "This sandbox doesn't exist.";

/**
 * Refuses an action the caller may not take on this sandbox. The owner, or their agent, reads,
 * opens, stops, deletes and restarts any preview. Only an agent of the person it was made for
 * changes it, or publishes it; to an agent publishing, any other is as missing as an unknown one.
 */
export function requireSandboxAction(
  ctx: SecurityContext,
  sandbox: SandboxOwnership,
  action: SandboxAction,
  notFound = SANDBOX_NOT_FOUND,
): void {
  requireSandboxCaller(ctx);
  if (ctx.agentConnection) {
    if (sandbox.slot === "AGENT" && sandbox.createdBy === ctx.user?.userId) return;
    if (action === "PUBLISH") throw new ApplicationError("NOT_FOUND", notFound);
  }
  if (AGENT_ONLY_ACTIONS.has(action)) {
    throw new ApplicationError(
      "FORBIDDEN",
      "This is an agent's sandbox; only that agent changes it.",
    );
  }
  if (action === "RESTART") requireBuildOwner(ctx, OWNER_RESTART_REFUSAL);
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
