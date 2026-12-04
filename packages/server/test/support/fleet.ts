import { onTestFinished } from "vitest";
import { connectDatabase, createLogger, test, TestEnv } from "@broccoli/api/testing";
import { fleetMigrations, fleetModule } from "@broccoli/module-fleet";
import { seedJob, seedTruck } from "@broccoli/module-fleet/testing";

import { optionalModules } from "../../src/modules";
import { signInEmployee } from "./timeOffRequestBrowser";

export const fleetTest = test.extend<{ env: TestEnv }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start({
      modules: [
        ...optionalModules({ timeOff: true }),
        { definition: fleetModule, migrations: fleetMigrations },
      ],
    });
    try {
      await use(env);
    } finally {
      await env.stop();
    }
  },
});

export async function fleetJobs(env: TestEnv) {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const admin = await signInEmployee(env, "Ben", ["ADMIN"]);
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const { orm } = database;
  const date = "2026-12-04";
  const truck = await seedTruck(orm, { plate: "ACME 1" });
  const own = await seedJob(orm, {
    reference: "J-3",
    date,
    driverId: sam.id,
    truckId: truck,
    status: "driving",
  });
  const other = await seedJob(orm, { reference: "J-2", date, driverId: admin.id });
  const unassigned = await seedJob(orm, { reference: "J-1", date });
  return { orm, sam, admin, own, other, unassigned, truck };
}
