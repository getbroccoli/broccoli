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

import { parkingSpaces, type Space } from "./parkingSpaces";

/** The permission object its grants name, and the record type its pages name. */
export const PARKING_SPACE = "acme.parking.space" satisfies PermissionObject;
export const PARKING_SPACE_TYPE = "acme.parking.Space";

const PARKING_SPACE_FIELDS: FieldDescription[] = [
  { name: "label", label: "Label", kind: "text", filterable: true, sortable: true },
  { name: "description", label: "Description", kind: "markdown" },
  { name: "holder", label: "Holder", kind: "person", filterable: true },
  { name: "assignedBy", label: "Assigned by", kind: "person" },
];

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
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map((space) => [space.id, spaceRecord(space)])),
    // Spaces are about nobody: only a scope holding "public", such as "all", reaches them.
    subjectsOf: async (ids) =>
      new Map((await spacesByIds(orm, ids)).map(({ id }) => [id, "public"])),
    permissions: { object: PARKING_SPACE, editableFields: ["description", "holder"] },
    port: {
      label: "Parking space",
      labelPlural: "Parking spaces",
      title: "label",
      fields: PARKING_SPACE_FIELDS,
      storage: PARKING_SPACE_STORAGE,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          storage: PARKING_SPACE_STORAGE,
          title: parkingSpaces.label,
          scope: { object: PARKING_SPACE },
          fields: PARKING_SPACE_FIELDS,
          toRecord: spaceRecord,
        }),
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
