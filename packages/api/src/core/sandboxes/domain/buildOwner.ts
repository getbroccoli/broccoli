import { ApplicationError } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** Build approval, release, revert and a preview restart from Settings require the owner’s own session, never an agent. */
export function requireBuildOwner(ctx: SecurityContext, refusal: string) {
  ctx.requireOwnIdentity();
  if (!ctx.user?.isOwner || ctx.agentConnection) throw new ApplicationError("FORBIDDEN", refusal);
  return ctx.user;
}
