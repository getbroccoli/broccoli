import { sql } from "drizzle-orm";
import { acquireJobOwner, MigrationFailed } from "@getbroccoli/api";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import { exampleJournal } from "@getbroccoli/module-example/testing";
import { onTestFinished, vi } from "vitest";

import {
  confirmedBuild,
  expect,
  optionalModules,
  seedBuildApproval,
  seedRequestedRelease,
  startTestBroccoliServer,
  test,
  testLiveImage,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Type the test's archive I/O against the private stock adapter.
import type { stockReleaseBackup } from "../../../api/src/core/sandboxes";

// The suite setup imports the server before this file can replace its archive I/O.
vi.hoisted(() => vi.resetModules());
vi.mock(
  "../../../api/src/core/sandboxes/adapters/stockReleasePreflight",
  async (importOriginal) => {
    const actual = await importOriginal<{ stockReleaseBackup: typeof stockReleaseBackup }>();
    return {
      ...actual,
      stockReleaseBackup: (options: Parameters<typeof stockReleaseBackup>[0]) => ({
        ...actual.stockReleaseBackup(options),
        refusal: () => Promise.resolve(null),
        publish: (identity: object) =>
          Promise.resolve({
            ...identity,
            formatVersion: 1,
            archiveBytes: 1,
            archiveDigest: "sha256:" + "a".repeat(64),
          }),
      }),
    };
  },
);

test("a release whose Example migration fails records which migrations did not apply", async ({
  orm,
  databaseUrl,
}) => {
  const previous = await seedBuildApproval(orm, [], confirmedBuild(1n));
  const pending = await seedRequestedRelease(orm, previous, ["sha256:" + "e".repeat(64)]);
  // A live record the new migration cannot take: its table already exists.
  await orm.execute(sql`create table example_items (id uuid)`);
  const owner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => owner.close());

  const startup = startTestBroccoliServer(databaseUrl, {
    supervisedJobs: { liveRelease: () => Promise.resolve({ owner, image: testLiveImage }) },
    modules: [
      ...optionalModules({ timeOff: true }),
      { definition: exampleModule, migrations: exampleMigrations },
    ],
  });

  await expect(startup).rejects.toBeInstanceOf(MigrationFailed);
  const { rows } = await orm.execute(sql`
    select phase, failure, failed_migration as "failedMigration",
      activation_order::text as "activationOrder"
    from module_builds where id = ${pending.id}`);
  expect(rows).toEqual([
    {
      phase: "RELEASE_FAILED",
      failure: "MIGRATION_FAILED",
      activationOrder: "2",
      failedMigration: {
        moduleId: exampleModule.id,
        journal: "__example_migrations",
        migrations: exampleJournal().map(({ tag }) => tag),
        sqlState: "42P07",
      },
    },
  ]);
});
