import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

import { permissionProfileRepository, permissionProfilesRepository } from "../../../core/security";
import { storedProfile } from "./profileMapping";

/**
 * A permission profile as a record type that keeps history: its stable key is the record id, and
 * only an admin acting as themselves reads it, also after the profile is deleted.
 */
export function permissionProfileRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "PermissionProfile",
    canonicalId: (recordId) => recordId || null,
    loadRecords: async (ids) => {
      const [found, counts] = await Promise.all([
        permissionProfilesRepository(orm).findByKeys(ids),
        permissionProfileRepository(orm).countProfiles(),
      ]);
      return new Map(found.map((row) => [row.key, storedProfile(row, counts.get(row.key) ?? 0)]));
    },
    readableIds: (ctx, ids) => {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return Promise.resolve(new Set(ids));
    },
  };
}
