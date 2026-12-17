import { onTestFinished } from "vitest";
import type { OptionalModule } from "@getbroccoli/api";
import { connectDatabase, createLogger, test, TestEnv } from "@getbroccoli/api/testing";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import { seedItem, seedAsset } from "@getbroccoli/module-example/testing";

import { optionalModules } from "../../src/modules";
import { signInEmployee } from "./timeOffRequestBrowser";

/** Time off and the example module, as `exampleTest` runs them. */
export const EXAMPLE_MODULES = [
  ...optionalModules({ timeOff: true }),
  { definition: exampleModule, migrations: exampleMigrations },
];

export const exampleTest = test.extend<{ env: TestEnv }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start({ modules: EXAMPLE_MODULES });
    try {
      await use(env);
    } finally {
      await env.stop();
    }
  },
});

export const approvalExample: OptionalModule = {
  migrations: exampleMigrations,
  definition: {
    ...exampleModule,
    create: (dependencies: Parameters<typeof exampleModule.create>[0]) => {
      const example = exampleModule.create(dependencies);
      const item = example.recordTypes["acme.example.Item"];
      if (!("permissions" in item) || !item.port) throw new Error("Expected a scoped item port");
      const { port } = item;
      return {
        ...example,
        recordTypes: {
          ...example.recordTypes,
          "acme.example.Item": {
            ...item,
            port: {
              ...port,
              describe: async (...args: Parameters<typeof port.read>) =>
                new Map([...(await port.read(...args))].map(([id]) => [id, "Megan’s claim"])),
            },
          },
        },
        appPages: [
          ...example.appPages,
          {
            path: "/approval-items/:item",
            frame: "app" as const,
            params: { item: { recordType: "acme.example.Item" } },
            catalog: "^0.1.7",
            spec: {
              root: "page",
              elements: { page: { type: "Page", props: { title: "Item" }, children: [] } },
            },
          },
        ],
      };
    },
  },
};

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
