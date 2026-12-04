import { parseUuid } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
} from "@broccoli/sdk/records";

import { fleetTrucks, type Truck, truckRepository } from "../db";

/** Trucks' permission object; a truck is about nobody. */
const TRUCK = "acme.fleet.truck";

/** A truck as a record type: about nobody, so every read grant on trucks reaches every truck. */
export function truckRecordType(orm: Orm): RecordTypeRegistration {
  const trucks = truckRepository(orm);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await trucks.findByIds(ids)).map((truck) => [truck.id, truckRecord(truck)])),
    subjectsOf: async (ids) =>
      new Map((await trucks.findByIds(ids)).map(({ id }) => [id, "public"])),
    permissions: { object: TRUCK, editableFields: [] },
    port: {
      label: "Truck",
      labelPlural: "Trucks",
      title: "plate",
      fields: TRUCK_FIELDS,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          table: fleetTrucks,
          id: fleetTrucks.id,
          title: fleetTrucks.plate,
          scope: { object: TRUCK },
          fields: TRUCK_FIELDS,
          columns: { plate: fleetTrucks.plate },
          toRecord: truckRecord,
        }),
      read: async (ctx, ids) => {
        const found = await trucks.findByIds(ids, await ctx.recordScope(TRUCK, "read"));
        return new Map(found.map((truck) => [truck.id, truckRecord(truck)]));
      },
    },
  };
}

const TRUCK_FIELDS: FieldDescription[] = [
  { name: "plate", label: "Plate", kind: "text", filterable: true },
];

function truckRecord(truck: Truck): PortRecord {
  return { id: truck.id, title: truck.plate, values: { plate: truck.plate } };
}
