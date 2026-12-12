import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { inject, onTestFinished } from "vitest";

import {
  confirmedBuild,
  connectDatabase,
  createEmptyTestDatabase,
  createLogger,
  expect,
  holdMigrationLock,
  sandboxTest,
  seedBuildApproval,
  testLiveImage,
} from "#test/support";
import { readStartupLiveBuild } from "./liveBuildStartup";

const releaseIdentity = "sha256:" + "1".repeat(64);
const migrationsFolder = fileURLToPath(new URL("../../../../drizzle/", import.meta.url));
const migrations = readMigrationFiles({ migrationsFolder });

const upgradeTest = sandboxTest.extend<{ databaseUrl: string }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  databaseUrl: async ({}, use) => {
    const db = await createEmptyTestDatabase(inject("testRun"));
    onTestFinished(() => db.drop());
    await migrateThrough(db.url, 48);
    await use(db.url);
  },
});

upgradeTest(
  "a repeatable-read startup waiting on the migration lock sees the newly confirmed build",
  async ({ databaseUrl, orm }) => {
    await migrateThrough(databaseUrl, 49);
    const logger = createLogger("silent");
    const reader = connectDatabase(databaseUrl, logger, { maxConnections: 1 });
    onTestFinished(() => reader.close());
    await reader.orm.execute(
      sql`set session characteristics as transaction isolation level repeatable read`,
    );
    const packages = ["sha256:" + "a".repeat(64)];
    const lock = await holdMigrationLock(databaseUrl);
    const startup = readStartupLiveBuild({ orm: reader.orm, logger, ...testLiveImage });
    try {
      await expect.poll(() => lock.hasWaitingSession()).toBe(true);
      await migrateThrough(databaseUrl, migrations.length - 1);
      await seedBuildApproval(orm, packages, confirmedBuild());
    } finally {
      await lock.release();
    }

    await expect(startup).resolves.toEqual({ ...testLiveImage, packages });
  },
);

sandboxTest.for(["ledger missing", "release columns missing"] as const)(
  "fails closed when the release schema contradicts its ledger (%s)",
  async (fault, { orm }) => {
    if (fault === "ledger missing") {
      await orm.execute(
        sql`delete from drizzle.__drizzle_migrations where created_at = ${migrations[50]!.folderMillis}`,
      );
    } else {
      await orm.execute(sql`alter table module_builds drop column activation_order`);
    }

    await expect(
      readStartupLiveBuild({
        orm,
        release: "1.0",
        releaseIdentity,
        logger: createLogger("silent"),
      }),
    ).rejects.toThrow();
  },
);

async function migrateThrough(databaseUrl: string, lastIndex: number) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const dialect = new PgDialect();
    await dialect.migrate(
      migrations.slice(0, lastIndex + 1),
      new NodePgSession(client, dialect, undefined),
      {
        migrationsFolder,
      },
    );
  } finally {
    await client.end();
  }
}
