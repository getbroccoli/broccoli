import { ApplicationError } from "../applicationError";
import type { SecurityContext } from "./securityContext";

/**
 * The security context of a request that needs one, such as a signed-in user's or the setup
 * holder's; throws `UNAUTHENTICATED` without one. Adapters (GraphQL, HTTP, MCP) call it, so
 * application code always receives a context.
 */
export function requireSignedIn(security: SecurityContext | null): SecurityContext {
  if (!security) {
    throw new ApplicationError("UNAUTHENTICATED", "Sign in to continue.");
  }
  return security;
}
