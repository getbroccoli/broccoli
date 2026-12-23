import { z } from "zod";
import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import { eq, inArray, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  type RecordTypeRegistration,
  recordStorage,
  storedRecordType,
} from "@getbroccoli/sdk/records";
import type { PermissionObject, SecurityContext } from "@getbroccoli/sdk/security";

import { parkingRules, RULES_ID } from "./parkingRules";
import { parkingSpaces, type Space } from "./parkingSpaces";

/** The permission object its grants name, and the record type its pages name. */
export const PARKING_SPACE = "acme.parking.space" satisfies PermissionObject;
export const PARKING_SPACE_TYPE = "acme.parking.Space";

const PARKING_SPACE_FIELDS: FieldDescription[] = [
  { name: "label", label: "Label", kind: "text", filterable: true, sortable: true },
  { name: "description", label: "Description", kind: "markdown" },
  { name: "holder", label: "Holder", kind: "person", filterable: true, groupable: true },
  { name: "assignedBy", label: "Assigned by", kind: "person" },
];

/** A cleared description saves as null, and text over 4000 characters is refused. */
const DESCRIPTION = z.string().max(4000).nullable();

/** Where a space's plain fields are stored, so Broccoli lists and saves them itself. */
const PARKING_SPACE_STORAGE = recordStorage({
  table: parkingSpaces,
  id: parkingSpaces.id,
  columns: {
    label: parkingSpaces.label,
    description: parkingSpaces.description,
    holder: parkingSpaces.holderId,
    assignedBy: parkingSpaces.assignedById,
  },
});

/** How screens list and read parking spaces, and how processes find the people of one. */
export function parkingSpaceRecordType(orm: Orm): RecordTypeRegistration {
  return {
    ...storedRecordType(orm, {
      storage: PARKING_SPACE_STORAGE,
      permissions: { object: PARKING_SPACE, editableFields: ["description", "holder"] },
      port: {
        label: "Parking space",
        labelPlural: "Parking spaces",
        title: "label",
        fields: PARKING_SPACE_FIELDS,
      },
      processes: {
        employeeFields: ["holder", "assignedBy"],
        readEmployees: async (tx, id) => {
          const [space] = await spacesByIds(tx, [id]);
          return space ? { holder: space.holderId, assignedBy: space.assignedById } : null;
        },
      },
    }),
    fieldSaved: async (ctx, tx, { recordId, field, newValue }) => {
      if (field === "description") {
        const parsed = DESCRIPTION.safeParse(newValue);
        if (!parsed.success) {
          throw new ApplicationError("INVALID_INPUT", parsed.error.issues[0]!.message);
        }
        return;
      }
      if (field === "holder") await assignHolder(ctx, tx, recordId, newValue);
    },
  };
}

/** Records who assigned the space's holder and, when the rules ask, asks the new holder to confirm. */
async function assignHolder(
  ctx: SecurityContext,
  tx: Tx,
  spaceId: string,
  holder: unknown,
): Promise<void> {
  await ormOf(tx)
    .update(parkingSpaces)
    .set({ assignedById: ctx.user?.employeeId ?? null })
    .where(eq(parkingSpaces.id, spaceId));
  const [rules] = await ormOf(tx).select().from(parkingRules).where(eq(parkingRules.id, RULES_ID));
  if (holder && rules?.askToConfirm) tx.publish("acme.parking.space_assigned", { spaceId });
}

/** The spaces of these ids; an id that is not a UUID matches none. */
export async function spacesByIds(db: Orm | Tx, ids: readonly string[]): Promise<Space[]> {
  const canonical = ids.flatMap((id) => parseUuid(id) ?? []);
  if (canonical.length === 0) return [];
  return ormOf(db).select().from(parkingSpaces).where(inArray(parkingSpaces.id, canonical));
}
