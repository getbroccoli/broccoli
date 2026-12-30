import {
  type EmployeeDirectory,
  isInRecordScope,
  type PermissionProfile,
  PrincipalSecurityContext,
  type ProfileDefinitions,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  liveProfilesOf,
  mayUseProfilesOf,
  readGivenProfiles,
  type ReadInvitedProfiles,
  readProfileDefinitions,
} from "../../security";
import { actingSessionRepository, instanceRepository } from "../db";

/**
 * Acting as another employee in a browser session: Broccoli applies that employee's live rights,
 * records and tasks while the signed-in user stays the author of every change. Who may is one rule,
 * checked when the profile offers it, when acting starts and again on every request.
 */
export interface ActingAsService {
  /**
   * The ids among `employeeIds` the caller may act as now: a signed-in user in their own browser
   * session, whose `act_as` grant reaches the employee, never themselves. Anyone but the owner also
   * needs to hold every profile the employee does, so acting adds no right.
   */
  actableEmployees: (ctx: SecurityContext, employeeIds: readonly string[]) => Promise<Set<string>>;
  /**
   * Makes the caller's session act as the employee; refuses with FORBIDDEN unless actable, and
   * when the session started acting as someone meanwhile.
   */
  startActing: (
    ctx: SecurityContext,
    acting: { sessionId: string; employeeId: string },
  ) => Promise<void>;
  /** Makes the session act as its signed-in user again; nothing when it does already. */
  stopActing: (ctx: SecurityContext, sessionId: string) => Promise<void>;
  /**
   * The security context of `actor` acting as the employee in this session, read afresh; null once
   * `actor` may no longer act as them, which also ends acting in that session.
   */
  resolveActing: (
    actor: SecurityContext,
    acting: { sessionId: string; employeeId: string },
  ) => Promise<SecurityContext | null>;
}

export function createActingAsService({
  orm,
  directory,
  readInvitedProfiles,
  profiles,
  logger,
}: {
  orm: Orm;
  directory: EmployeeDirectory;
  /** What acting as someone who has not joined applies, while their invite works. */
  readInvitedProfiles: ReadInvitedProfiles;
  /** The build's permission profiles, which the employee's rights come from. */
  profiles: ProfileDefinitions;
  logger: Logger;
}): ActingAsService {
  const actableProfiles = (ctx: SecurityContext, employeeIds: readonly string[]) =>
    readActableProfiles(ctx, employeeIds, (reached) =>
      readProfilesOfEmployees({ orm, directory, readInvitedProfiles, profiles }, reached),
    );
  return {
    actableEmployees: async (ctx, employeeIds) =>
      new Set((await actableProfiles(ctx, employeeIds)).keys()),

    async startActing(ctx, { sessionId, employeeId }) {
      ctx.requireOwnIdentity();
      if (!(await actableProfiles(ctx, [employeeId])).has(employeeId)) {
        throw new ApplicationError("FORBIDDEN", "You cannot act as this person.");
      }
      if (!(await actingSessionRepository(orm).startActing(sessionId, employeeId))) {
        throw new ApplicationError("FORBIDDEN", "You are acting as someone already.");
      }
      logger.info({ userId: ctx.user?.userId, employeeId }, "Started acting as an employee");
    },

    async stopActing(ctx, sessionId) {
      await actingSessionRepository(orm).stopActing(sessionId);
      if (ctx.actor) {
        logger.info(
          { userId: ctx.actor.userId, employeeId: ctx.user?.employeeId },
          "Stopped acting as an employee",
        );
      }
    },

    async resolveActing(actor, { sessionId, employeeId }) {
      const theirs = (await actableProfiles(actor, [employeeId])).get(employeeId);
      if (!actor.user || !theirs) {
        await actingSessionRepository(orm).stopActingAs(sessionId, employeeId);
        logger.info(
          { userId: actor.user?.userId, employeeId },
          "Stopped acting as an employee the user may no longer act as",
        );
        return null;
      }
      const definitions = await readProfileDefinitions(orm, profiles);
      return PrincipalSecurityContext.user(
        {
          ...actor.user,
          isOwner: theirs.includes("OWNER"),
          permissionProfiles: theirs,
          employeeId,
        },
        directory,
        { profiles: definitions, actor: actor.user },
      );
    },
  };
}

/** What reading employees' live profiles needs: the database, people, their invites and the loaded profiles. */
interface ProfileReading {
  orm: Orm;
  directory: EmployeeDirectory;
  readInvitedProfiles: ReadInvitedProfiles;
  profiles: ProfileDefinitions;
}

/**
 * The employees among `employeeIds` the caller may act as, with the live, loaded profiles
 * `readProfiles` gives for the ones their grant reaches. The rule behind `ActingAsService`, for a
 * caller that explains the answer from the same profiles.
 */
export async function readActableProfiles(
  ctx: SecurityContext,
  employeeIds: readonly string[],
  readProfiles: (employeeIds: readonly string[]) => Promise<Map<string, PermissionProfile[]>>,
): Promise<Map<string, PermissionProfile[]>> {
  const caller = ctx.user;
  if (!caller || ctx.actor || ctx.agentConnection) return new Map();
  const scope = await ctx.recordScope("employee", "act_as");
  const reached = employeeIds.filter(
    (id) => id !== caller.employeeId && isInRecordScope(scope, id),
  );
  if (reached.length === 0) return new Map();
  const profiles = await readProfiles(reached);
  const holder = { isOwner: caller.isOwner, profiles: caller.permissionProfiles };
  return new Map([...profiles].filter(([, theirs]) => mayUseProfilesOf(holder, theirs)));
}

/** Each existing employee's live, loaded profiles, by employee. */
async function readProfilesOfEmployees(
  { orm, directory, readInvitedProfiles, profiles }: ProfileReading,
  employeeIds: readonly string[],
): Promise<Map<string, PermissionProfile[]>> {
  const [{ people, given }, owner, definitions] = await Promise.all([
    readGivenProfiles(orm, employeeIds, readInvitedProfiles, async (ids) =>
      [...(await directory.usersOfEmployees(ids))].map(([id, userId]) => ({ id, userId })),
    ),
    instanceRepository(orm).readOwner(),
    readProfileDefinitions(orm, profiles),
  ]);
  return liveProfilesOf(people, given, owner?.userId ?? null, definitions);
}
