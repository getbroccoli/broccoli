import type { Orm } from "@broccoli/sdk/db";
import type { RecordTypeRegistration } from "@broccoli/sdk/records";

import { permissionProfilesRepository } from "../../../core/security";

/**
 * A permission profile as a record type that keeps history: its stable key is the record id, and
 * only an admin acting as themselves reads it, also after the profile is deleted.
 */
export function permissionProfileRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "PermissionProfile",
    canonicalId: (recordId) => recordId || null,
    loadRecords: async (ids) => {
      const found = await permissionProfilesRepository(orm).findByKeys(ids);
      return new Map(found.map((row) => [row.key, { ...row, id: row.key }]));
    },
    readableIds: (ctx, ids) => {
      ctx.require("MANAGE_PERMISSIONS");
      ctx.requireOwnIdentity();
      return Promise.resolve(new Set(ids));
    },
  };
}
