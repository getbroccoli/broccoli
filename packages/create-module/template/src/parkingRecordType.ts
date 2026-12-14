import { z } from "zod";
import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import { eq, inArray, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";
import {
  countRecordGroups,
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordListSource,
  type RecordTypeRegistration,
  recordStorage,
} from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  type PermissionObject,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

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

/**
 * The description's limit, the message its page action's schema gave for text over it, and the null
 * a cleared description saves as.
 */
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
  const listSource = {
    db: orm,
    storage: PARKING_SPACE_STORAGE,
    title: parkingSpaces.label,
    scope: { object: PARKING_SPACE },
    fields: PARKING_SPACE_FIELDS,
    toRecord: spaceRecord,
  } satisfies RecordListSource<typeof parkingSpaces>;
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map((space) => [space.id, spaceRecord(space)])),
    // Spaces are about nobody: only a scope holding "public", such as "all", reaches them.
    subjectsOf: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map(({ id }) => [id, "public"])),
    permissions: { object: PARKING_SPACE, editableFields: ["description", "holder"] },
    // A saved field keeps the bookkeeping its page action did, in the save's own transaction.
    fieldSaved: async (ctx, tx, { recordId, field, newValue }) => {
      if (field === "description") {
        const parsed = DESCRIPTION.safeParse(newValue);
        if (!parsed.success) {
          throw new ApplicationError("INVALID_INPUT", parsed.error.issues[0]!.message);
        }
        return;
      }
      if (field === "holder") {
        await assignHolder(ctx, tx, recordId, newValue);
      }
    },
    port: {
      label: "Parking space",
      labelPlural: "Parking spaces",
      title: "label",
      fields: PARKING_SPACE_FIELDS,
      storage: PARKING_SPACE_STORAGE,
      list: (ctx, args) => listRecords(ctx, args, listSource),
      groups: (ctx, args) => countRecordGroups(ctx, args, listSource),
      read: async (ctx, ids) => {
        if (!isInRecordScope(await ctx.recordScope(PARKING_SPACE, "read"), "public")) {
          return new Map();
        }
        return new Map(
          (await spacesByIds(orm, ids)).map((space) => [space.id, spaceRecord(space)]),
        );
      },
    },
    processes: {
      readSubjects: async (tx, ids) =>
        new Map((await spacesByIds(tx, ids)).map(({ id }) => [id, null])),
      employeeFields: ["holder", "assignedBy"],
      readEmployees: async (tx, id) => {
        const [space] = await spacesByIds(tx, [id]);
        return space ? { holder: space.holderId, assignedBy: space.assignedById } : null;
      },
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

function spaceRecord(space: Space): PortRecord {
  return {
    id: space.id,
    title: space.label,
    values: {
      label: space.label,
      description: space.description,
      holder: space.holderId,
      assignedBy: space.assignedById,
    },
  };
}

/** The spaces of these ids; an id that is not a UUID matches none. */
export async function spacesByIds(db: Orm | Tx, ids: readonly string[]): Promise<Space[]> {
  const canonical = ids.flatMap((id) => parseUuid(id) ?? []);
  if (canonical.length === 0) return [];
  return ormOf(db).select().from(parkingSpaces).where(inArray(parkingSpaces.id, canonical));
}
