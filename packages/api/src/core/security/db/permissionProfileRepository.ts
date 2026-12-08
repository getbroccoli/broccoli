import { and, asc, count, eq, inArray } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { PermissionProfile } from "@broccoli/sdk/security";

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
   */
  replaceProfiles(
    userId: string,
    profiles: readonly PermissionProfile[],
    loaded: readonly PermissionProfile[],
  ): Promise<ReplacedProfiles>;
}

export function permissionProfileRepository(db: Orm | Tx): PermissionProfileRepository {
  const orm = () => ormOf(db);
  const findProfiles = async (userIds: readonly string[]) => {
    const rows =
      userIds.length === 0
        ? []
        : await orm()
            .select()
            .from(userPermissionProfiles)
            .where(inArray(userPermissionProfiles.userId, [...userIds]));
    const profiles = new Map<string, PermissionProfile[]>();
    for (const { userId, profile } of rows) {
      profiles.set(userId, [...(profiles.get(userId) ?? []), profile]);
    }
    return profiles;
  };
  return {
    findProfiles,

    async countProfiles() {
      const rows = await orm()
        .select({ profile: userPermissionProfiles.profile, peopleCount: count() })
        .from(userPermissionProfiles)
        .groupBy(userPermissionProfiles.profile);
      return new Map(rows.map(({ profile, peopleCount }) => [profile, Number(peopleCount)]));
    },

    replaceProfiles: async (userId, profiles, loaded) => {
      // Two saves at once take turns, so each sees what the other saved.
      await orm().select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
      const custom = profiles.filter(isCustomProfileKey).toSorted();
      const existing =
        custom.length === 0
          ? []
          : await orm()
              .select({ profile: permissionProfiles.key })
              .from(permissionProfiles)
              .where(inArray(permissionProfiles.key, custom))
              .orderBy(asc(permissionProfiles.key))
              .for("update");
      const found = new Set(existing.map(({ profile }) => profile));
      const missing = custom.filter((profile) => !found.has(profile));
      const missingSet = new Set(missing);
      const assigned = profiles.filter((profile) => !missingSet.has(profile));
      const before = await orm()
        .delete(userPermissionProfiles)
        .where(
          and(
            eq(userPermissionProfiles.userId, userId),
            inArray(userPermissionProfiles.profile, [...loaded]),
          ),
        )
        .returning({ profile: userPermissionProfiles.profile });
      if (assigned.length > 0) {
        await orm()
          .insert(userPermissionProfiles)
          .values(assigned.map((profile) => ({ userId, profile })));
      }
      return { replaced: before.map(({ profile }) => profile), missing };
    },
  };
}
