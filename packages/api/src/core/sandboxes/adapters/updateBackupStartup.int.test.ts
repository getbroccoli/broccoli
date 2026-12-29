import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { type FileHandle, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sql, type Orm } from "@getbroccoli/sdk/db";
import { onTestFinished, vi } from "vitest";

import {
  acquireJobOwner,
  createEventBus,
  createLogger,
  expect,
  holdTableLock,
  liveState,
  tableExists,
  test,
  transactor,
} from "#test/support";
import { broccoliUpdatesRepository } from "../db";
import { backupBeforeUpdate, rollbackPendingUpdate } from "../app";
import { createReleaseBackups, stockReleaseBackup } from ".";

test("a release change with pending Broccoli migrations takes a backup and records UPDATE_STARTED", async ({
  orm,
  transact,
}) => {
  await seedLastServedRelease(orm, "1.0");
  await markCoreMigrationsPending(orm);
  const dir = await dataDirectory();
  const bytes = Buffer.from("completed update backup");
  const dump = vi.fn(async (archive: FileHandle) => {
    await archive.writeFile(bytes);
  });
  const backups = createReleaseBackups(dir, {
    dump,
    async verify(path) {
      expect(await readFile(path)).toEqual(bytes);
    },
  });

  await backupBeforeUpdate({
    transact,
    backup: backups,
    release: "2.0",
    logger: createLogger("silent"),
  });

  const started = await broccoliUpdatesRepository(orm).started();
  expect(started).toMatchObject({
    fromRelease: "1.0",
    toRelease: "2.0",
    status: "UPDATE_STARTED",
    servedAt: null,
    rolledBackAt: null,
  });
  expect(started?.backupIdentity).toEqual({
    backupId: started?.id,
    fromRelease: "1.0",
    toRelease: "2.0",
  });
  expect(started?.startedAt).toBeInstanceOf(Date);
  expect(await backups.readUpdate(started!.backupIdentity)).toEqual({
    ...started!.backupIdentity,
    formatVersion: 1,
    archiveBytes: bytes.length,
    archiveDigest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
  });
  expect(dump).toHaveBeenCalledTimes(1);
});

test("a release change without pending Broccoli migrations takes no backup", async ({
  orm,
  transact,
}) => {
  await seedLastServedRelease(orm, "1.0");
  const dir = await dataDirectory();
  const dump = vi.fn(async () => {});
  const backups = createReleaseBackups(dir, { dump, verify: () => Promise.resolve() });

  await backupBeforeUpdate({
    transact,
    backup: backups,
    release: "2.0",
    logger: createLogger("silent"),
  });

  expect(dump).not.toHaveBeenCalled();
  expect(await broccoliUpdatesRepository(orm).started()).toBeNull();
  expect(await readdir(join(dir, "backups")).catch(() => [])).toEqual([]);
});

test("an old image restores an unserved update and serves the old data", async ({
  orm,
  databaseUrl,
}) => {
  const logger = createLogger("silent");
  await seedLastServedRelease(orm, "1.0");
  await markCoreMigrationsPending(orm);
  await orm.execute(sql`
    create table public.update_marker (value text not null);
    insert into public.update_marker values ('before update');
  `);
  const dir = await dataDirectory();
  const backups = realBackups(dir, databaseUrl);
  await backupBeforeUpdate({
    transact: transactor(orm, createEventBus(logger)),
    backup: backups,
    release: "2.0",
    logger,
  });
  const started = (await broccoliUpdatesRepository(orm).started())!;
  const before = await liveState(orm);
  await orm.execute(sql`
    create table public.update_residue (id int);
    insert into public.update_marker values ('after update started');
  `);
  const owner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => owner.close());
  const stock = stockReleaseBackup({ databaseUrl, dataDir: dir, owner });

  await rollbackPendingUpdate({
    transact: transactor({ transaction: owner.ormTransaction.bind(owner) }, createEventBus(logger)),
    restore: (identity, reconciliation) => stock.restore(identity, reconciliation),
    release: "1.0",
    logger,
  });

  const after = await liveState(orm);
  delete before.contents["public.broccoli_updates"];
  delete after.contents["public.broccoli_updates"];
  expect(after).toEqual(before);
  expect(await markerValues(orm)).toEqual([{ value: "before update" }]);
  expect(await tableExists(orm, "update_residue")).toBe(false);
  expect(await broccoliUpdatesRepository(orm).find(started.id)).toMatchObject({
    id: started.id,
    fromRelease: "1.0",
    toRelease: "2.0",
    backupIdentity: started.backupIdentity,
    status: "UPDATE_ROLLED_BACK",
    servedAt: null,
  });
  expect((await broccoliUpdatesRepository(orm).find(started.id))?.rolledBackAt).toBeInstanceOf(
    Date,
  );
});

test("an interrupted update restore is retried on the next start", async ({ orm, databaseUrl }) => {
  const logger = createLogger("silent");
  await seedLastServedRelease(orm, "1.0");
  await markCoreMigrationsPending(orm);
  await orm.execute(sql`
    create table public.update_marker (value text not null);
    insert into public.update_marker values ('before update');
  `);
  const dir = await dataDirectory();
  const backups = realBackups(dir, databaseUrl);
  await backupBeforeUpdate({
    transact: transactor(orm, createEventBus(logger)),
    backup: backups,
    release: "2.0",
    logger,
  });
  const started = (await broccoliUpdatesRepository(orm).started())!;
  await orm.execute(sql`
    create table public.update_residue (id int);
    insert into public.update_marker values ('after update started');
  `);
  const blocker = await holdTableLock(databaseUrl, "update_residue");
  const firstOwner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => firstOwner.close());
  const firstStock = stockReleaseBackup({ databaseUrl, dataDir: dir, owner: firstOwner });

  const interrupted = expect(
    rollbackPendingUpdate({
      transact: transactor(
        { transaction: firstOwner.ormTransaction.bind(firstOwner) },
        createEventBus(logger),
      ),
      restore: (identity, reconciliation) => firstStock.restore(identity, reconciliation),
      release: "1.0",
      logger,
    }),
  ).rejects.toThrow();
  try {
    await expect.poll(() => restoreSessions(orm, true), { timeout: 10_000 }).toBe(1);
    await firstOwner.close();
    await interrupted;
  } finally {
    await blocker.release();
  }
  await expect.poll(() => restoreSessions(orm), { timeout: 10_000 }).toBe(0);
  expect(await broccoliUpdatesRepository(orm).find(started.id)).toMatchObject({
    status: "UPDATE_STARTED",
  });
  expect(await markerValues(orm)).toContainEqual({ value: "after update started" });

  const nextOwner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => nextOwner.close());
  const nextStock = stockReleaseBackup({ databaseUrl, dataDir: dir, owner: nextOwner });
  await rollbackPendingUpdate({
    transact: transactor(
      { transaction: nextOwner.ormTransaction.bind(nextOwner) },
      createEventBus(logger),
    ),
    restore: (identity, reconciliation) => nextStock.restore(identity, reconciliation),
    release: "1.0",
    logger,
  });

  expect(await broccoliUpdatesRepository(orm).find(started.id)).toMatchObject({
    status: "UPDATE_ROLLED_BACK",
  });
  expect(await markerValues(orm)).toEqual([{ value: "before update" }]);
  expect(await tableExists(orm, "update_residue")).toBe(false);
});

async function dataDirectory() {
  const dir = await mkdtemp(join(tmpdir(), "broccoli-update-backups-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function seedLastServedRelease(orm: Orm, release: string) {
  await broccoliUpdatesRepository(orm).saveLastServedRelease(release);
}

async function markCoreMigrationsPending(orm: Orm) {
  await orm.execute(
    sql`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`,
  );
}

function realBackups(dir: string, databaseUrl: string) {
  return createReleaseBackups(dir, {
    dump: (archive) => pgDump(databaseUrl, archive.fd),
    verify: () => Promise.resolve(),
  });
}

function pgDump(databaseUrl: string, fd: number) {
  const url = new URL(databaseUrl);
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      "/usr/lib/postgresql/18/bin/pg_dump",
      ["--no-password", "--format=custom"],
      {
        env: {
          PGHOST: url.hostname,
          PGPORT: url.port,
          PGUSER: decodeURIComponent(url.username),
          PGPASSWORD: decodeURIComponent(url.password),
          PGDATABASE: url.pathname.slice(1),
        },
        stdio: ["ignore", fd, "inherit"],
      },
    );
    child.once("error", reject);
    child.once("close", (status) =>
      status === 0 ? resolve() : reject(new Error("pg_dump failed")),
    );
  });
}

async function markerValues(orm: Orm) {
  return (await orm.execute(sql`select value from public.update_marker`)).rows;
}

async function restoreSessions(orm: Orm, waitingOnLock = false) {
  const { rows } = await orm.execute(sql`
    select 1 from pg_catalog.pg_stat_activity
    where datname = pg_catalog.current_database() and application_name = 'psql'
      and (not ${waitingOnLock} or wait_event_type = 'Lock')`);
  return rows.length;
}
