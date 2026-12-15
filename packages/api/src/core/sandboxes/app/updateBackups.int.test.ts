import { sql, type Orm } from "@getbroccoli/sdk/db";
import { vi } from "vitest";

import { createLogger, expect, test } from "#test/support";
import { broccoliUpdatesRepository } from "../db";
import { backupBeforeUpdate, markUpdateServed } from "./updateBackups";

test("an update with pending Broccoli migrations backs up when no release served yet", async ({
  orm,
  transact,
}) => {
  await markCoreMigrationsPending(orm);
  const completed = {
    backupId: "11111111-1111-4111-8111-111111111111",
    fromRelease: "UNRECORDED",
    toRelease: "2.0",
    formatVersion: 1 as const,
    archiveBytes: 1,
    archiveDigest: "sha256:" + "a".repeat(64),
  };
  const backup = {
    readUpdate: vi.fn(() => Promise.resolve(null)),
    publishUpdate: vi.fn((identity: typeof completed) =>
      Promise.resolve({
        ...identity,
        formatVersion: 1 as const,
        archiveBytes: 1,
        archiveDigest: completed.archiveDigest,
      }),
    ),
  };

  await backupBeforeUpdate({
    transact,
    backup,
    release: "2.0",
    logger: createLogger("silent"),
  });

  expect(backup.publishUpdate).toHaveBeenCalledWith({
    backupId: expect.any(String) as string,
    fromRelease: "UNRECORDED",
    toRelease: "2.0",
  });
  expect(await broccoliUpdatesRepository(orm).started()).toMatchObject({
    fromRelease: "UNRECORDED",
    toRelease: "2.0",
    status: "UPDATE_STARTED",
  });
});

test("an existing local update backup is still published so a missing stored copy catches up", async ({
  orm,
  transact,
}) => {
  await seedLastServedRelease(orm, "1.0");
  await markCoreMigrationsPending(orm);
  const identity = {
    backupId: "11111111-1111-4111-8111-111111111111",
    fromRelease: "1.0",
    toRelease: "2.0",
  };
  const completed = {
    ...identity,
    formatVersion: 1 as const,
    archiveBytes: 1,
    archiveDigest: "sha256:" + "a".repeat(64),
  };
  await broccoliUpdatesRepository(orm).insertStarted({
    id: identity.backupId,
    fromRelease: identity.fromRelease,
    toRelease: identity.toRelease,
    backupIdentity: identity,
    startedAt: new Date("2026-01-01T00:00:00Z"),
  });
  const backup = {
    readUpdate: vi.fn(() => Promise.resolve(completed)),
    publishUpdate: vi.fn(() => Promise.resolve(completed)),
  };

  await backupBeforeUpdate({
    transact,
    backup,
    release: "2.0",
    logger: createLogger("silent"),
  });

  expect(backup.publishUpdate).toHaveBeenCalledWith(identity);
  expect(await broccoliUpdatesRepository(orm).started()).toMatchObject({
    id: identity.backupId,
    fromRelease: "1.0",
    toRelease: "2.0",
    status: "UPDATE_STARTED",
  });
});

test("an old release start leaves an unserved update and the last served release unchanged", async ({
  orm,
  transact,
}) => {
  await seedLastServedRelease(orm, "1.0");
  const id = "11111111-1111-4111-8111-111111111111";
  await broccoliUpdatesRepository(orm).insertStarted({
    id,
    fromRelease: "1.0",
    toRelease: "2.0",
    backupIdentity: { backupId: id, fromRelease: "1.0", toRelease: "2.0" },
    startedAt: new Date("2026-01-01T00:00:00Z"),
  });

  await markUpdateServed({ transact, release: "1.5", logger: createLogger("silent") });

  expect(await broccoliUpdatesRepository(orm).find(id)).toMatchObject({
    status: "UPDATE_STARTED",
    servedAt: null,
  });
  expect(await broccoliUpdatesRepository(orm).lastServedRelease()).toBe("1.0");
});

async function seedLastServedRelease(orm: Orm, release: string) {
  await broccoliUpdatesRepository(orm).saveLastServedRelease(release);
}

async function markCoreMigrationsPending(orm: Orm) {
  await orm.execute(
    sql`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`,
  );
}
