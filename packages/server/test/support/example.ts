import { onTestFinished } from "vitest";
import { connectDatabase, createLogger, test, TestEnv } from "@getbroccoli/api/testing";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import { seedItem, seedAsset } from "@getbroccoli/module-example/testing";

import { optionalModules } from "../../src/modules";
import { signInEmployee } from "./timeOffRequestBrowser";

export const exampleTest = test.extend<{ env: TestEnv }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start({
      modules: [
        ...optionalModules({ timeOff: true }),
        { definition: exampleModule, migrations: exampleMigrations },
      ],
    });
    try {
      await use(env);
    } finally {
      await env.stop();
    }
  },
});

export async function exampleItems(env: TestEnv) {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const admin = await signInEmployee(env, "Ben", ["ADMIN"], "Okafor");
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const { orm } = database;
  const date = "2026-12-04";
  const asset = await seedAsset(orm, { name: "Asset 1" });
  const own = await seedItem(orm, {
    reference: "I-3",
    date,
    assigneeId: sam.id,
    assetId: asset,
    status: "active",
  });
  const other = await seedItem(orm, { reference: "I-2", date, assigneeId: admin.id });
  const unassigned = await seedItem(orm, { reference: "I-1", date });
  return { orm, sam, admin, own, other, unassigned, asset };
}
