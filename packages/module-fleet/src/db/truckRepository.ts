import { anyOf, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";
import type { RecordScope } from "@broccoli/sdk/security";

import { fleetTrucks } from "./fleetTrucksTable";

/** Reads trucks, and deletes them all when the workspace resets; the fleet has no other writes yet. */
export interface TruckRepository {
  /** The trucks among these ids, none when `scope` reaches nothing; trucks are about nobody, so any read scope reaches them all. */
  findByIds(ids: readonly string[], scope?: RecordScope): Promise<Truck[]>;
  deleteAll(): Promise<void>;
}

export type Truck = typeof fleetTrucks.$inferSelect;

export function truckRepository(db: Orm | Tx): TruckRepository {
  return {
    findByIds: async (ids, scope) =>
      scope === "none"
        ? []
        : ormOf(db).select().from(fleetTrucks).where(anyOf(fleetTrucks.id, ids)),
    deleteAll: async () => {
      await ormOf(db).delete(fleetTrucks);
    },
  };
}
