import type { IncomingHttpHeaders } from "node:http";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** The security context of a request, and the session cookies to send back with the response. */
export interface RequestSecurity {
  /** Null without a valid session. */
  security: SecurityContext | null;
  /** `Set-Cookie` values for a session that was due for renewal; empty otherwise. */
  renewedCookies: string[];
  /** Verified Better Auth session id, available only to server-side browser adapters. */
  browserSessionId?: string;
}

/**
 * Reads the security context of a request from its headers; see `resolveSecurityContext`. With
 * `renew: false` a session due for renewal stays so, for a caller that cannot send cookies back.
 */
export type SecurityResolver = (
  headers: IncomingHttpHeaders,
  options?: { renew: boolean },
) => Promise<RequestSecurity>;
