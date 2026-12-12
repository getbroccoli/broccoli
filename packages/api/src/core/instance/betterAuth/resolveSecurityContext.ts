import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders } from "node:http";
import type { Orm } from "@getbroccoli/sdk/db";

import type { AuthSource } from "../../auth";
import { isCrossOrigin } from "../helpers";
import {
  type AgentConnectionOfCall,
  type EmployeeDirectory,
  PrincipalSecurityContext,
  type ProfileDefinitions,
  profilesOf,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import {
  permissionProfileRepository,
  readProfileDefinitions,
  type RequestSecurity,
} from "../../security";
import { type ActingAsService, createSetupSessionService, createInstanceService } from "../app";
import type { Instance } from "../domain";
import { readSetupToken } from "./setupCookie";

/** What resolving a user's rights reads: their reporting line and the build's permission profiles. */
export interface Permissions {
  directory: EmployeeDirectory;
  profiles: ProfileDefinitions;
}

const setupSessions = createSetupSessionService();
const instances = createInstanceService();

/**
 * The signed-in user of a request, as themselves or as the employee their session acts as, or the
 * browser holding setup; the demo's provisional owner only until the demo ends. Reading the
 * session also extends one that is due for renewal, unless `renew` is false; the GraphQL adapter
 * sends `renewedCookies` back, or the browser's cookie would expire before the session does.
 */
export async function resolveSecurityContext(
  authSource: AuthSource,
  orm: Orm,
  people: Permissions & { actingAs: ActingAsService },
  requestHeaders: IncomingHttpHeaders,
  { renew }: { renew: boolean } = { renew: true },
): Promise<RequestSecurity> {
  const auth = await authSource.current();
  // A managed instance waiting for init has no auth, so nobody is signed in. A page on
  // another origin gets no authority from the browser's cookies, nor does a request carrying
  // the external agent's bearer token, which only the agent routes read.
  if (
    !auth ||
    isCrossOrigin(requestHeaders, auth.options.baseURL) ||
    requestHeaders.authorization !== undefined
  ) {
    return { security: null, renewedCookies: [] };
  }
  // Better Auth answers a request without a session cookie without a query.
  const { headers, response: session } = await auth.api.getSession({
    headers: fromNodeHeaders(requestHeaders),
    query: { disableRefresh: !renew },
    returnHeaders: true,
  });
  const renewedCookies = headers.getSetCookie();
  if (!session) {
    return { security: await resolveSetupHolder(orm, requestHeaders), renewedCookies };
  }
  const security = await resolveSessionSecurity(orm, people, session);
  return security
    ? { security, renewedCookies, browserSessionId: session.session.id }
    : { security: null, renewedCookies: [] };
}

/**
 * The security context of a browser session: its user, or the employee it acts as while the user
 * still may; null for the demo's provisional owner after the demo ended.
 */
export async function resolveSessionSecurity(
  orm: Orm,
  people: Permissions & { actingAs: ActingAsService },
  session: {
    user: { id: string; email: string };
    session: { id: string; actingAsEmployeeId?: string | null };
  },
): Promise<SecurityContext | null> {
  const user = await resolveUserSecurity(orm, people, session.user);
  const { id: sessionId, actingAsEmployeeId: employeeId } = session.session;
  if (!user || !employeeId) {
    return user;
  }
  return (await people.actingAs.resolveActing(user, { sessionId, employeeId })) ?? user;
}

/**
 * The security context of a signed-in user, read afresh: their profiles, owner flag and employee;
 * with `agentConnection`, their connected agent acting as them. Null for the demo's provisional
 * owner after the demo ended.
 */
export async function resolveUserSecurity(
  orm: Orm,
  { directory, profiles }: Permissions,
  {
    id: userId,
    email,
    agentConnection = null,
  }: { id: string; email: string; agentConnection?: AgentConnectionOfCall | null },
): Promise<SecurityContext | null> {
  const instance = await instances.readInstance(orm);
  const isOwner = userId === instance.ownerUserId;
  if (hasDemoEnded(instance, userId)) {
    return null;
  }
  const definitions = await readProfileDefinitions(orm, profiles);
  const user = {
    userId,
    email,
    isOwner,
    permissionProfiles: profilesOf(
      (await permissionProfileRepository(orm).findProfiles([userId])).get(userId) ?? [],
      isOwner,
      definitions,
    ),
    employeeId: await directory.employeeIdOfUser(userId),
  };
  return PrincipalSecurityContext.user(user, directory, { profiles: definitions, agentConnection });
}

/** Whether the user is the demo's provisional owner after its deadline, which nothing extends. */
function hasDemoEnded(instance: Instance, userId: string): boolean {
  const deadline = instance.demoDeadlineOf(userId);
  return deadline !== null && deadline <= new Date();
}

/** The setup holder, for a request carrying the live setup token; otherwise null. */
async function resolveSetupHolder(
  orm: Orm,
  requestHeaders: IncomingHttpHeaders,
): Promise<SecurityContext | null> {
  const token = readSetupToken(requestHeaders.cookie);
  if (!token || (await setupSessions.readSetupHolder(orm, { token, now: new Date() })) !== "you") {
    return null;
  }
  return PrincipalSecurityContext.setupHolder();
}
