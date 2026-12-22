import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  type RecordTypeRegistration,
  recordStorage,
  storedRecordType,
} from "@getbroccoli/sdk/records";
import type { PermissionObject } from "@getbroccoli/sdk/security";

import { parkingRules } from "./parkingRules";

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
  return storedRecordType(orm, {
    storage: PARKING_RULES_STORAGE,
    permissions: { object: PARKING_RULES, editableFields: ["askToConfirm"] },
    port: {
      label: "Parking rules",
      labelPlural: "Parking rules",
      title: "name",
      fields: PARKING_RULES_FIELDS,
    },
  });
}
