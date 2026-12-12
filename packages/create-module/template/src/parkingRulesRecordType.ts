import { parseUuid } from "@getbroccoli/sdk";
import { inArray, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
  recordStorage,
} from "@getbroccoli/sdk/records";
import { isInRecordScope, type PermissionObject } from "@getbroccoli/sdk/security";

import { parkingRules, type Rules } from "./parkingRules";

/** The permission object its grants name, and the record type its pages name. */
export const PARKING_RULES = "acme.parking.rules" satisfies PermissionObject;
export const PARKING_RULES_TYPE = "acme.parking.Rules";

const PARKING_RULES_FIELDS: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text" },
  { name: "askToConfirm", label: "Ask the new holder to confirm", kind: "boolean" },
];

/** Where the rules' plain fields are stored, so Broccoli lists and saves them itself. */
const PARKING_RULES_STORAGE = recordStorage({
  table: parkingRules,
  id: parkingRules.id,
  columns: { name: parkingRules.name, askToConfirm: parkingRules.askToConfirm },
});

/** How the rules page reads the module's one settings row. */
export function parkingRulesRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await rulesByIds(orm, ids)).map((rules) => [rules.id, rulesRecord(rules)])),
    // The rules are about nobody, so everyone reads them; only admins may change them.
    subjectsOf: async (ids) =>
      new Map((await rulesByIds(orm, ids)).map(({ id }) => [id, "public"])),
    permissions: { object: PARKING_RULES, editableFields: ["askToConfirm"] },
    port: {
      label: "Parking rules",
      labelPlural: "Parking rules",
      title: "name",
      fields: PARKING_RULES_FIELDS,
      storage: PARKING_RULES_STORAGE,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          storage: PARKING_RULES_STORAGE,
          title: parkingRules.name,
          scope: { object: PARKING_RULES },
          fields: PARKING_RULES_FIELDS,
          toRecord: rulesRecord,
        }),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(PARKING_RULES, "read"), "public")) {
          return new Map();
        }
        return new Map((await rulesByIds(orm, ids)).map((rules) => [rules.id, rulesRecord(rules)]));
      },
    },
  };
}

function rulesRecord(rules: Rules): PortRecord {
  return {
    id: rules.id,
    title: rules.name,
    values: { name: rules.name, askToConfirm: rules.askToConfirm },
  };
}

/** The rules rows of these ids; an id that is not a UUID matches none. */
async function rulesByIds(db: Orm | Tx, ids: readonly string[]): Promise<Rules[]> {
  const canonical = ids.flatMap((id) => parseUuid(id) ?? []);
  if (canonical.length === 0) return [];
  return ormOf(db).select().from(parkingRules).where(inArray(parkingRules.id, canonical));
}
