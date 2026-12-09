import { ApplicationError, invalidInput } from "@broccoli/sdk";
import { parseUuid } from "@broccoli/sdk";
import { ormOf, type Tx } from "@broccoli/sdk/db";
import type { ModuleDependencies } from "@broccoli/sdk/module";
import { type Employee, employeeNotFound } from "@broccoli/sdk/employees";

import { createOwnerService } from "../../../core/instance";
import { createRecordHistoryService, parseChangeReason } from "../../../core/records";
import {
  isInRecordScope,
  parseGivenProfiles,
  type PermissionProfile,
  type ProfileDefinitions,
  profilesOf,
  type Scope,
  type SecurityContext,
} from "@broccoli/sdk/security";
import type { HistoryLine } from "@broccoli/sdk/records";
import {
  permissionProfileRepository,
  readGiveableProfiles,
  readListedProfileDefinitions,
} from "../../../core/security";
import { employeeRepository, inviteRepository } from "../db";
import { parseEmployeeIds, permissionProfilesText } from "../domain";
import {
  changePermissionProfiles as changeProfilesForPeople,
  type ChangedPermissionProfiles,
} from "./changePermissionProfiles";
import { employeeDirectory } from "./employeeDirectory";
import { readableResult } from "./readableResult";

const owners = createOwnerService();
const recordHistory = createRecordHistoryService();

/** What a person's profiles let them reach, for Settings → Permissions → Test permissions. */
export interface PermissionTest {
  /** Their loaded profiles, `EMPLOYEE` first and `OWNER` for the owner's. */
  profiles: PermissionProfile[];
  /** False when nobody signs in as them yet; `profiles` are then what they get on joining. */
  joined: boolean;
  /** How many people each scope reaches from them. */
  reach: PermissionScopeReach[];
}

/** How many people one scope reaches from a person. */
export interface PermissionScopeReach {
  scope: Scope;
  people: number;
}

/** The permission profiles of the user each employee signs in as. */
export interface EmployeePermissionService {
  /**
   * Replaces the loaded profiles given to the user an employee signs in as, keeping an off module's,
   * and records the change in the employee's history, in one transaction; the line is null when the
   * set was unchanged. Refuses a profile that is not loaded or is `OWNER`, an unknown id with
   * NOT_FOUND, an employee without a user, and the owner. The employee and line are
   * null when the caller may not read the employee.
   */
  setPermissionProfiles: (
    ctx: SecurityContext,
    input: { id: string; profiles: readonly PermissionProfile[]; changeReason?: string | null },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  /**
   * Adds `give` and removes `remove` for many people in one transaction: joined people in storage,
   * unjoined people with an open invite to their current email on that invite, and one history line
   * per person whose set changed. Skips the owner and people not invited yet. Refuses a profile that
   * is not loaded or is `OWNER`, and an unknown id with NOT_FOUND. Returns the people it changed and
   * invited, and the caller may read.
   */
  changePermissionProfiles: (
    ctx: SecurityContext,
    input: {
      employeeIds: readonly string[];
      give: readonly PermissionProfile[];
      remove: readonly PermissionProfile[];
    },
  ) => Promise<ChangedPermissionProfiles>;
  /**
   * The loaded profiles of the user each employee signs in as, by employee id, `EMPLOYEE` first and
   * `OWNER` for the owner's. Employees without a user, or whom the caller may not read, are left out.
   */
  readPermissionProfiles: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, PermissionProfile[]>>;
  /**
   * The newest history line that gave this profile to each of these people, by employee id: the
   * change whose new value lists the profile and whose old value did not. People with no such
   * line are left out; empty for a caller without `MANAGE_PERMISSIONS` or while acting as someone.
   */
  readProfileGivings: (
    ctx: SecurityContext,
    profile: PermissionProfile,
    employeeIds: readonly string[],
  ) => Promise<Map<string, HistoryLine>>;
  /**
   * What each employee's profiles let them reach, by employee id: their loaded profiles, for an
   * unjoined person those of their open invite, and how many people each scope reaches from them.
   * Empty for a caller without `MANAGE_PERMISSIONS`, while acting as someone, or for people they
   * may not read.
   */
  readPermissionTest: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, PermissionTest>>;
  /**
   * The module and stored custom profiles, active or deactivated, which the person panel names
   * beside `ADMIN`, in load order; none for a caller who reads no employee, as they read nobody's
   * profiles.
   */
  readModuleProfiles: (
    ctx: SecurityContext,
  ) => Promise<{ id: PermissionProfile; label: string; description: string }[]>;
}

export function createEmployeePermissionService({
  orm,
  transact,
  logger,
  profiles: definitions,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The build's permission profiles: the ones that may be given and shown. */
  profiles: ProfileDefinitions;
}): EmployeePermissionService {
  return {
    async readModuleProfiles(ctx) {
      if ((await ctx.recordScope("employee", "read")) === "none") return [];
      const listed = await readListedProfileDefinitions(orm, definitions);
      // Only module and custom profiles carry a label; built-in ones take the client's words.
      return Object.entries(listed).flatMap(([id, definition]) =>
        definition?.label !== undefined
          ? [{ id, label: definition.label, description: definition.description ?? "" }]
          : [],
      );
    },
    async setPermissionProfiles(ctx, { id, profiles, changeReason }) {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_PERMISSIONS");
      const giveable = await readGiveableProfiles(orm, definitions);
      const given = parseGivenProfiles(profiles, giveable.definitions);
      // The panel shows every listed profile but Owner, so leaving one out removes it.
      const loaded = Object.keys(giveable.definitions).filter((key) => key !== "OWNER");
      const reason = parseChangeReason(changeReason);
      const employeeId = parseUuid(id);
      if (!employeeId) {
        throw employeeNotFound();
      }
      const { employee, historyLine } = await transact(async (tx) => {
        const { employee, userId } = await readChangeableEmployee(tx, employeeId);
        // The set it replaces, not one read before, so two saves at once record one change.
        const { replaced, missing, unassignable } = await permissionProfileRepository(
          tx,
        ).replaceProfiles(userId, given, loaded, giveable.inactive);
        // A custom profile deleted since the definitions were read gives nothing, and so does a
        // deactivated one the person does not hold.
        if (missing.length > 0 || unassignable.length > 0) {
          throw invalidInput([{ field: "profiles", code: "not_assignable" }]);
        }
        const before = permissionProfilesText(replaced, giveable.definitions);
        const after = permissionProfilesText(given, giveable.definitions);
        if (before === after) {
          return { employee, historyLine: null };
        }
        const [line] = await recordHistory.append(ctx, tx, {
          recordType: "employee",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          reason,
          records: [
            {
              recordId: employeeId,
              changes: [{ field: "permissionProfiles", oldValue: before, newValue: after }],
            },
          ],
        });
        return { employee, historyLine: line! };
      });
      if (historyLine) {
        logger.info(
          { employeeId, historyId: historyLine.id, permissionProfiles: given },
          "Changed an employee's permission profiles",
        );
      }
      return readableResult(ctx, employee, historyLine);
    },
    async changePermissionProfiles(
      ctx,
      { employeeIds: askedIds, give: askedGive, remove: askedRemove },
    ) {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_PERMISSIONS");
      const giveable = await readGiveableProfiles(orm, definitions);
      const give = parseGivenProfiles(askedGive, giveable.definitions);
      const remove = parseRemovedProfiles(askedRemove);
      const employeeIds = parseEmployeeIds(askedIds);
      const changed = await transact((tx) =>
        changeProfilesForPeople(tx, ctx, {
          employeeIds,
          give,
          remove,
          merged: giveable.definitions,
          inactive: giveable.inactive,
        }),
      );
      logger.info(
        {
          operation: "changePermissionProfiles",
          employeeIds,
          given: give,
          removed: remove,
          changed: changed.historyLines.length,
          skipped: changed.skipped.length,
        },
        "Changed permission profiles for many people",
      );
      return readableChange(ctx, changed);
    },
    async readPermissionProfiles(ctx, employeeIds) {
      const scope = await ctx.recordScope("employee", "read");
      const ids = employeeIds.flatMap((id) => {
        const employeeId = parseUuid(id);
        return employeeId && isInRecordScope(scope, employeeId) ? [employeeId] : [];
      });
      const linked = (ids.length === 0 ? [] : await employeeRepository(orm).findByIds(ids)).flatMap(
        ({ id, userId }) => (userId ? [{ id, userId }] : []),
      );
      if (linked.length === 0) return new Map();
      const stored = await permissionProfileRepository(orm).findProfiles(
        linked.map(({ userId }) => userId),
      );
      const ownerUserId = (await owners.readOwner(orm))?.userId;
      const listed = await readListedProfileDefinitions(orm, definitions);
      return new Map(
        linked.map(({ id, userId }) => [
          id,
          profilesOf(stored.get(userId) ?? [], userId === ownerUserId, listed),
        ]),
      );
    },
    async readProfileGivings(ctx, profile, employeeIds) {
      if (ctx.actor !== null || !ctx.can("MANAGE_PERMISSIONS")) return new Map();
      const scope = await ctx.recordScope("employee", "read");
      const ids = employeeIds.flatMap((id) => {
        const employeeId = parseUuid(id);
        return employeeId && isInRecordScope(scope, employeeId) ? [employeeId] : [];
      });
      if (ids.length === 0) return new Map();
      return recordHistory.readNewestListAdditions(orm, {
        recordType: "employee",
        recordIds: ids,
        field: "permissionProfiles",
        value: profile,
      });
    },
    async readPermissionTest(ctx, employeeIds) {
      if (ctx.actor !== null || !ctx.can("MANAGE_PERMISSIONS")) return new Map();
      const scope = await ctx.recordScope("employee", "read");
      const ids = [
        ...new Set(
          employeeIds.flatMap((id) => {
            const employeeId = parseUuid(id);
            return employeeId && isInRecordScope(scope, employeeId) ? [employeeId] : [];
          }),
        ),
      ];
      if (ids.length === 0) return new Map();
      const employees = await employeeRepository(orm).findByIds(ids);
      if (employees.length === 0) return new Map();
      const userIds = employees.flatMap(({ userId }) => (userId === null ? [] : [userId]));
      const unjoined = employees.flatMap(({ id, userId }) => (userId === null ? [id] : []));
      const stored = await permissionProfileRepository(orm).findProfiles(userIds);
      const openInvites = await inviteRepository(orm).findOpen(unjoined);
      const ownerUserId = (await owners.readOwner(orm))?.userId;
      const merged = await readListedProfileDefinitions(orm, definitions);
      const directory = employeeDirectory(orm);
      const [managers, people, reports] = await Promise.all([
        directory.managersAbove(ids),
        employeeRepository(orm).count(),
        Promise.all(ids.map((id) => directory.reportsBelow(id))),
      ]);
      const reportsOf = new Map(ids.map((id, index) => [id, reports[index]!]));
      const inviteProfilesOf = new Map(
        openInvites.map(({ employeeId, profiles }) => [employeeId, profiles]),
      );
      return new Map(
        employees.map(({ id, userId }) => [
          id,
          {
            profiles: profilesOf(
              userId === null ? (inviteProfilesOf.get(id) ?? []) : (stored.get(userId) ?? []),
              userId !== null && userId === ownerUserId,
              merged,
            ),
            joined: userId !== null,
            reach: reachOf({
              reports: reportsOf.get(id) ?? [],
              managers: managers.get(id) ?? [],
              people,
            }),
          },
        ]),
      );
    },
  };
}

/** How many people each scope reaches from a person, counting as `ScopeResolver` does. */
function reachOf({
  reports,
  managers,
  people,
}: {
  reports: readonly { depth: number }[];
  managers: readonly string[];
  people: number;
}): PermissionScopeReach[] {
  return [
    { scope: "self", people: 1 },
    { scope: "direct_reports", people: reports.filter(({ depth }) => depth === 1).length },
    { scope: "all_reports", people: reports.length },
    { scope: "managers", people: managers.length },
    { scope: "all", people },
  ];
}

/** The employee whose profiles may change: one who joined and is not the owner; refuses others. */
async function readChangeableEmployee(tx: Tx, employeeId: string) {
  const employee = await employeeRepository(tx).findById(employeeId);
  if (!employee) {
    throw employeeNotFound();
  }
  if (!employee.userId) {
    throw invalidInput([{ field: "id", code: "not_joined" }]);
  }
  if (employee.userId === (await owners.readOwner(ormOf(tx)))?.userId) {
    throw new ApplicationError("FORBIDDEN", "The owner's permissions cannot change.");
  }
  return { employee, userId: employee.userId };
}

/** The profiles a bulk remove accepts: any stored one except `OWNER` and `EMPLOYEE`. */
function parseRemovedProfiles(profiles: readonly PermissionProfile[]): PermissionProfile[] {
  if (profiles.some((profile) => profile === "OWNER" || profile === "EMPLOYEE")) {
    throw invalidInput([{ field: "profiles", code: "not_assignable" }]);
  }
  return [...new Set(profiles)];
}

/** The change as its caller may see it: only the people and lines they may read. */
async function readableChange(
  ctx: SecurityContext,
  changed: ChangedPermissionProfiles,
): Promise<ChangedPermissionProfiles> {
  const scope = await ctx.recordScope("employee", "read");
  const isReadable = (employeeId: string) => isInRecordScope(scope, employeeId);
  return {
    employees: changed.employees.filter(({ id }) => isReadable(id)),
    historyLines: changed.historyLines.filter(({ recordId }) => isReadable(recordId)),
    skipped: changed.skipped.filter(({ employeeId }) => isReadable(employeeId)),
  };
}
