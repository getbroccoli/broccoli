import { anyOf, type Orm, ormOf, type Tx } from "@broccoli/sdk/db";

import { fleetServiceRequests } from "./fleetServiceRequestsTable";

/** Stores the service requests the public form sends, and deletes them all when the workspace resets. */
export interface ServiceRequestRepository {
  insertRequest(request: NewServiceRequest): Promise<ServiceRequest>;
  findByIds(ids: readonly string[]): Promise<ServiceRequest[]>;
  deleteAll(): Promise<void>;
}

export type ServiceRequest = typeof fleetServiceRequests.$inferSelect;

export type NewServiceRequest = Pick<ServiceRequest, "name" | "email" | "details">;

export function serviceRequestRepository(db: Orm | Tx): ServiceRequestRepository {
  return {
    insertRequest: async (request) => {
      const [inserted] = await ormOf(db).insert(fleetServiceRequests).values(request).returning();
      return inserted!;
    },
    findByIds: (ids) =>
      ormOf(db).select().from(fleetServiceRequests).where(anyOf(fleetServiceRequests.id, ids)),
    deleteAll: async () => {
      await ormOf(db).delete(fleetServiceRequests);
    },
  };
}
