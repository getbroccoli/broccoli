import type { Orm } from "@broccoli/sdk/db";

import { fleetJobs, fleetTrucks } from "../../src/db";

export async function seedTruck(orm: Orm, input: { plate: string }): Promise<string> {
  const [truck] = await orm.insert(fleetTrucks).values(input).returning({ id: fleetTrucks.id });
  return truck!.id;
}

export async function seedJob(
  orm: Orm,
  input: Pick<
    typeof fleetJobs.$inferInsert,
    "reference" | "date" | "driverId" | "dispatcherId" | "truckId"
  > &
    Partial<Pick<typeof fleetJobs.$inferInsert, "status">>,
): Promise<string> {
  const [job] = await orm
    .insert(fleetJobs)
    .values({ ...input, status: input.status ?? "planned" })
    .returning({ id: fleetJobs.id });
  return job!.id;
}
