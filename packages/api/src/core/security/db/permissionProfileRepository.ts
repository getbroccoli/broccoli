import { and, eq, inArray } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { PermissionProfile } from "@broccoli/sdk/security";

import { user } from "../../auth";
import { userPermissionProfiles } from "./userPermissionProfilesTable";

/** The permission profiles given to users, stored in Postgres; never the default one. */
export interface PermissionProfileRepository {
  /** Each user's stored profiles, by user id; users without any are left out. */
  findProfiles(userIds: readonly string[]): Promise<Map<string, PermissionProfile[]>>;
  /**
   * Replaces a user's stored profiles among `loaded` with `profiles` under a lock on the user,
   * keeping the others, such as an off module's, and returns the ones it replaced.
   */
  replaceProfiles(
    userId: string,
    profiles: readonly PermissionProfile[],
    loaded: readonly PermissionProfile[],
  ): Promise<PermissionProfile[]>;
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

    replaceProfiles: async (userId, profiles, loaded) => {
      // Two saves at once take turns, so each sees what the other saved.
      await orm().select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
      const before = await orm()
        .delete(userPermissionProfiles)
        .where(
          and(
            eq(userPermissionProfiles.userId, userId),
            inArray(userPermissionProfiles.profile, [...loaded]),
          ),
        )
        .returning({ profile: userPermissionProfiles.profile });
      if (profiles.length > 0) {
        await orm()
          .insert(userPermissionProfiles)
          .values(profiles.map((profile) => ({ userId, profile })));
      }
      return before.map(({ profile }) => profile);
    },
  };
}
