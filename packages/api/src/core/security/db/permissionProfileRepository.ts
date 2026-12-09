import { and, asc, count, inArray } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { PermissionProfile } from "@getbroccoli/sdk/security";

import { user } from "../../auth";
import { isCustomProfileKey } from "../domain";
import { permissionProfiles } from "./permissionProfilesTable";
import { userPermissionProfiles } from "./userPermissionProfilesTable";

/** What replacing a user's stored profiles did. */
export interface ReplacedProfiles {
  /** The profiles it removed from the user, among the loaded ones. */
  replaced: PermissionProfile[];
  /** The incoming custom profiles that no longer exist, so none of them was assigned. */
  missing: PermissionProfile[];
  /** The incoming deactivated profiles the user did not hold, so none of them was assigned. */
  unassignable: PermissionProfile[];
}

/** One user's stored profiles before and after a delta. */
export interface UserProfileChange {
  userId: string;
  before: PermissionProfile[];
  after: PermissionProfile[];
}

/** What adding and removing profiles for many users did. */
export interface ChangedProfiles {
  /** Each user's profiles before and after, in user id order. */
  changes: UserProfileChange[];
  /** The given custom profiles that no longer exist, so none of them was assigned. */
  missing: PermissionProfile[];
  /** The given deactivated profiles a person did not hold, so none of them was assigned. */
  unassignable: PermissionProfile[];
}

/** The permission profiles given to users, stored in Postgres; never the default one. */
export interface PermissionProfileRepository {
  /** Each user's stored profiles, by user id; users without any are left out. */
  findProfiles(userIds: readonly string[]): Promise<Map<string, PermissionProfile[]>>;
  /** How many users hold each stored profile, by profile; profiles nobody holds are left out. */
  countProfiles(): Promise<Map<string, number>>;
  /**
   * Replaces a user's stored profiles among `loaded` with `profiles` under a lock on the user,
   * keeping the others, such as an off module's. Holds the incoming custom profiles in key order
   * until the caller commits, so one deleted meanwhile gives nothing, and says which ones were.
   * A deactivated profile in `inactive` is only kept, never newly assigned.
   */
  replaceProfiles(
    userId: string,
    profiles: readonly PermissionProfile[],
    loaded: readonly PermissionProfile[],
    inactive?: ReadonlySet<PermissionProfile>,
  ): Promise<ReplacedProfiles>;
  /**
   * Adds `give` and removes `remove` from each user's stored profiles under locks on the users in
   * id order and then the given custom profiles in key order, keeping every profile outside the
   * delta. Holds the custom profiles until the caller commits, so one deleted meanwhile gives
   * nothing, and says which ones were. A deactivated profile in `inactive` is only kept, never
   * newly given. Returns each user's set before and after.
   */
  changeProfiles(
    userIds: readonly string[],
    give: readonly PermissionProfile[],
    remove: readonly PermissionProfile[],
    inactive?: ReadonlySet<PermissionProfile>,
  ): Promise<ChangedProfiles>;
}

export function permissionProfileRepository(db: Orm | Tx): PermissionProfileRepository {
  const orm = () => ormOf(db);
  return {
    findProfiles: (userIds) => profilesOfUsers(db, userIds),

    async countProfiles() {
      const rows = await orm()
        .select({ profile: userPermissionProfiles.profile, peopleCount: count() })
        .from(userPermissionProfiles)
        .groupBy(userPermissionProfiles.profile);
      return new Map(rows.map(({ profile, peopleCount }) => [profile, Number(peopleCount)]));
    },

    replaceProfiles: async (userId, profiles, loaded, inactive) => {
      // Two saves at once take turns, so each sees what the other saved.
      await lockUsers(db, [userId]);
      const { assigned, missing } = await lockGivenProfiles(db, profiles);
      const held = (await profilesOfUsers(db, [userId])).get(userId) ?? [];
      const unassignable = unheldInactive(assigned, inactive, [held]);
      if (unassignable.length > 0) return { replaced: [], missing, unassignable };
      const replaced = await writeProfiles(db, [userId], assigned, loaded);
      return { replaced, missing, unassignable: [] };
    },

    changeProfiles: async (userIds, give, remove, inactive) => {
      const users = [...new Set(userIds)].toSorted();
      await lockUsers(db, users);
      const { assigned, missing } = await lockGivenProfiles(db, give);
      const before = await profilesOfUsers(db, users);
      const unassignable = unheldInactive(
        assigned,
        inactive,
        users.map((userId) => before.get(userId) ?? []),
      );
      if (unassignable.length > 0) return { changes: [], missing, unassignable };
      await writeProfiles(db, users, assigned, remove);
      const after = await profilesOfUsers(db, users);
      return {
        changes: users.map((userId) => ({
          userId,
          before: before.get(userId) ?? [],
          after: after.get(userId) ?? [],
        })),
        missing,
        unassignable: [],
      };
    },
  };
}

/** The deactivated profiles some person does not hold, which a write may not newly give. */
function unheldInactive(
  profiles: readonly PermissionProfile[],
  inactive: ReadonlySet<PermissionProfile> | undefined,
  held: readonly (readonly PermissionProfile[])[],
): PermissionProfile[] {
  if (!inactive || inactive.size === 0) return [];
  return profiles.filter(
    (profile) =>
      inactive.has(profile) && held.some((profilesOfPerson) => !profilesOfPerson.includes(profile)),
  );
}

/** Holds the users' rows in id order, the first lock every assignment write takes. */
async function lockUsers(db: Orm | Tx, users: readonly string[]): Promise<void> {
  if (users.length === 0) return;
  await ormOf(db)
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.id, [...users]))
    .orderBy(asc(user.id))
    .for("update");
}

/**
 * Holds the given custom profiles in key order and says which no longer exist; the ones that do
 * may be assigned.
 */
async function lockGivenProfiles(
  db: Orm | Tx,
  give: readonly PermissionProfile[],
): Promise<{ assigned: PermissionProfile[]; missing: PermissionProfile[] }> {
  const custom = give.filter(isCustomProfileKey).toSorted();
  const existing =
    custom.length === 0
      ? []
      : await ormOf(db)
          .select({ profile: permissionProfiles.key })
          .from(permissionProfiles)
          .where(inArray(permissionProfiles.key, custom))
          .orderBy(asc(permissionProfiles.key))
          .for("update");
  const found = new Set(existing.map(({ profile }) => profile));
  const missing = custom.filter((profile) => !found.has(profile));
  const missingSet = new Set(missing);
  return { assigned: give.filter((profile) => !missingSet.has(profile)), missing };
}

/**
 * Adds the assigned profiles to each user and removes the asked ones, both in one statement each;
 * returns the removed ones. A row one user already holds stays, so a write never takes away a
 * profile it did not ask to remove.
 */
async function writeProfiles(
  db: Orm | Tx,
  users: readonly string[],
  assigned: readonly PermissionProfile[],
  remove: readonly PermissionProfile[],
): Promise<PermissionProfile[]> {
  if (users.length === 0) return [];
  const orm = ormOf(db);
  const removed =
    remove.length === 0
      ? []
      : await orm
          .delete(userPermissionProfiles)
          .where(
            and(
              inArray(userPermissionProfiles.userId, [...users]),
              inArray(userPermissionProfiles.profile, [...remove]),
            ),
          )
          .returning({ profile: userPermissionProfiles.profile });
  if (assigned.length > 0) {
    await orm
      .insert(userPermissionProfiles)
      .values(users.flatMap((userId) => assigned.map((profile) => ({ userId, profile }))))
      .onConflictDoNothing();
  }
  return removed.map(({ profile }) => profile);
}

/** Each user's stored profiles, by user id; users without any are left out. */
async function profilesOfUsers(
  db: Orm | Tx,
  userIds: readonly string[],
): Promise<Map<string, PermissionProfile[]>> {
  if (userIds.length === 0) return new Map();
  const rows = await ormOf(db)
    .select()
    .from(userPermissionProfiles)
    .where(inArray(userPermissionProfiles.userId, [...userIds]));
  const profiles = new Map<string, PermissionProfile[]>();
  for (const { userId, profile } of rows) {
    profiles.set(userId, [...(profiles.get(userId) ?? []), profile]);
  }
  return profiles;
}
