import { randomUUID } from "node:crypto";

import type { ProfileDefinitions, RecordAction } from "@broccoli/sdk/security";

import { customProfileKey, type PermissionCatalog, type StoredGrant } from "../../../core/security";
import type { ProfileGrant } from "../domain";

/** The submitted or copied grants as stored ones, each with its generated key. */
export function grantsToStore(grants: readonly ProfileGrant[]): StoredGrant[] {
  return grants.map((grant) => ({ ...grant, key: customProfileKey(randomUUID()) }));
}

/** Every object Admin grants, with its actions; `act_as` is offered only on employees. */
export function permissionCatalog(definitions: ProfileDefinitions): PermissionCatalog {
  const catalog = new Map<
    string,
    { actions: RecordAction[]; fields: string[]; sensitiveFields: string[] }
  >();
  for (const grant of definitions.ADMIN.grants) {
    const entry = catalog.get(grant.object) ?? { actions: [], fields: [], sensitiveFields: [] };
    for (const action of grant.actions) {
      if (action === "act_as" && grant.object !== "employee") continue;
      if (!entry.actions.includes(action)) entry.actions.push(action);
    }
    catalog.set(grant.object, entry);
  }
  return Object.fromEntries(catalog);
}
