import { ApplicationError } from "@broccoli/sdk";
import type { SecurityContext } from "@broccoli/sdk/security";

/** Build approval, release and revert require the owner’s own session, never an agent. */
export function requireBuildOwner(ctx: SecurityContext, refusal: string) {
  ctx.requireOwnIdentity();
  if (!ctx.user?.isOwner || ctx.agentConnection) throw new ApplicationError("FORBIDDEN", refusal);
  return ctx.user;
}
