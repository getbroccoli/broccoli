import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { NodePgSession } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { inject, onTestFinished } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  buildApproval,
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
import { revertPendingRelease } from "./revertRelease";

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
  "startup reads a released build before the note column is added",
  async ({ databaseUrl, orm }) => {
    await migrateThrough(databaseUrl, migrations.length - 2);
    const build = { ...testLiveImage, packages: ["sha256:" + "a".repeat(64)] };
    await seedReleaseWithoutNote(orm, buildApproval(build), confirmedBuild());

    await expect(
      readStartupLiveBuild({ orm, logger: createLogger("silent"), ...testLiveImage }),
    ).resolves.toEqual(build);
  },
);

upgradeTest(
  "startup can refuse a pending revert before the note column is added",
  async ({ databaseUrl, orm, transact }) => {
    await migrateThrough(databaseUrl, migrations.length - 2);
    const previous = buildApproval();
    await seedReleaseWithoutNote(orm, previous, confirmedBuild());
    const active = { ...buildApproval(), baseReleasedBuildId: previous.id };
    await seedReleaseWithoutNote(orm, active, confirmedBuild(2n));
    const revert = {
      requestedBy: "former-owner",
      requestedAt: "2026-01-03T00:00:00Z",
      evidence: "0",
      refusal: null,
      revertedAt: null,
    };
    await orm.execute(
      sql`update module_builds set revert = ${JSON.stringify(revert)} where id = ${active.id}`,
    );
    const unexpectedBackup = () => Promise.reject(new Error("Revert should have been refused"));

    await revertPendingRelease({
      transact,
      image: testLiveImage,
      backup: {
        refusal: unexpectedBackup,
        publishUndo: unexpectedBackup,
        restore: unexpectedBackup,
      },
      lost: new AbortController().signal,
      logger: createLogger("silent"),
    });

    const { rows } = await orm.execute(
      sql`select revert->>'refusal' as refusal from module_builds where id = ${active.id}`,
    );
    expect(rows).toEqual([{ refusal: "REQUESTER_NO_LONGER_OWNER" }]);
  },
);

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

async function seedReleaseWithoutNote(
  orm: Orm,
  approval: ReturnType<typeof buildApproval> & { baseReleasedBuildId?: string },
  release: ReturnType<typeof confirmedBuild>,
) {
  await orm.execute(sql`
    insert into module_builds (
      id, build, build_digest, tested_in_run, sandbox_name, starting_data, started_by_agent,
      approved_by, approved_at, base_released_build_id, base_build_digest, module, version, phase,
      release_id, release_requested_at, release_requested_by, activation_order, released_at
    ) values (
      ${approval.id}, ${JSON.stringify(approval.build)}, ${approval.buildDigest}, ${approval.testedInRun},
      ${approval.sandboxName}, ${approval.startingData}, ${approval.startedByAgent}, ${approval.approvedBy},
      ${approval.approvedAt.toISOString()}, ${approval.baseReleasedBuildId ?? null},
      ${approval.baseBuildDigest}, ${approval.module}, ${approval.version}, ${release.phase},
      ${release.releaseId}, ${release.releaseRequestedAt.toISOString()}, ${release.releaseRequestedBy},
      ${release.activationOrder}, ${release.releasedAt.toISOString()}
    )
  `);
}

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
