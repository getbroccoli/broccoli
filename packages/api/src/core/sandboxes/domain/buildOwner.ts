import { ApplicationError } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { AGENT_PUBLISH_SCOPE } from "../../agentAccess";

/** Release reviews, revert and a preview restart from Settings require the owner’s own session, never an agent. */
export function requireBuildOwner(ctx: SecurityContext, refusal: string) {
  ctx.requireOwnIdentity();
  if (!ctx.user?.isOwner || ctx.agentConnection) throw new ApplicationError("FORBIDDEN", refusal);
  return ctx.user;
}

/** Publishing also lets the owner's agent through when its token was given the publish scope. */
export function requireVersionPublisher(ctx: SecurityContext, refusal: string) {
  ctx.requireOwnIdentity();
  const agentMayPublish = ctx.agentConnection?.scopes.has(AGENT_PUBLISH_SCOPE) ?? true;
  if (!ctx.user?.isOwner || !agentMayPublish) throw new ApplicationError("FORBIDDEN", refusal);
  return ctx.user;
}
