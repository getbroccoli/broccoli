import type { Orm } from "@getbroccoli/sdk/db";

import type { Auth, AuthSource } from "../../auth";
import { createInstanceService, type ManagedAssignment } from "../../instance";

const instances = createInstanceService();

/**
 * Builds Better Auth from the stored assignment the first time one exists. Until then
 * every call reads the database again, so an init committed by another replica, or
 * before a restart, is picked up without polling or a restart.
 */
export function managedAuth(orm: Orm, build: (assignment: ManagedAssignment) => Auth): AuthSource {
  let auth: Auth | undefined;
  return {
    current: async () => {
      if (auth) {
        return auth;
      }
      const { assignment } = await instances.readInstance(orm);
      // Two concurrent first calls may both read the assignment; the first build wins.
      auth ??= assignment ? build(assignment) : undefined;
      return auth ?? null;
    },
  };
}
