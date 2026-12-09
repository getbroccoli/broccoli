import { anyOf, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { exampleRequests } from "./exampleRequestsTable";

/** Stores the service requests the public form sends, and deletes them all when the workspace resets. */
export interface RequestRepository {
  insertRequest(request: NewRequest): Promise<Request>;
  findByIds(ids: readonly string[]): Promise<Request[]>;
  deleteAll(): Promise<void>;
}

export type Request = typeof exampleRequests.$inferSelect;

export type NewRequest = Pick<Request, "name" | "email" | "details">;

export function requestRepository(db: Orm | Tx): RequestRepository {
  return {
    insertRequest: async (request) => {
      const [inserted] = await ormOf(db).insert(exampleRequests).values(request).returning();
      return inserted!;
    },
    findByIds: (ids) =>
      ormOf(db).select().from(exampleRequests).where(anyOf(exampleRequests.id, ids)),
    deleteAll: async () => {
      await ormOf(db).delete(exampleRequests);
    },
  };
}
