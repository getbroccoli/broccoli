import { randomUUID } from "node:crypto";
import { appendFile, mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql, type Orm } from "@broccoli/sdk/db";
import { onTestFinished } from "vitest";

import {
  acquireJobOwner,
  confirmedBuild,
  createEventBus,
  createLogger,
  expect,
  holdTableLock,
  liveState,
  OWNER,
  pgDump,
  seedBuildApproval,
  snapshot,
  tableExists,
  test,
  testLiveImage,
  transactor,
} from "#test/support";
import { prepareSupervisedBuild } from "../app";
import {
  activateRequestedRelease,
  type JobAdmissionRelease,
  moduleBuildsRepository,
  reconcileReleaseForJobAdmission,
  recordReleaseFailure,
} from "../db";
import type { BackupIdentity } from "../domain";
import { createReleaseBackups } from "./releaseBackups";
import { stockReleaseBackup } from "./stockReleasePreflight";

const failedMigration = {
  moduleId: "example",
  journal: "__example_migrations",
  migrations: ["0002_requests_unique"],
  sqlState: "23505",
};

test("a start after a failed release puts back live's data and its previous build", async ({
  orm,
  databaseUrl,
  seed,
}) => {
  await seed.employees(3);
  const live = await releaseTo(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activateAndFail();
  await addResidue(orm);

  const started = await live.start();

  expect(started).toEqual({ build: live.previous.build });
  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...live.pending,
    phase: "RELEASE_FAILED",
    failure: "MIGRATION_FAILED",
    failedMigration,
  });
});

test("recovers an activation whose start ended before recording why", async ({
  orm,
  databaseUrl,
}) => {
  const live = await releaseTo(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activate();
  await addResidue(orm);

  expect(await live.start()).toEqual({ build: live.previous.build });

  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...live.pending,
    phase: "RELEASE_FAILED",
    failure: "START_INTERRUPTED",
    failedMigration: null,
  });
});

test("later starts neither restore again nor refuse", async ({ orm, databaseUrl }) => {
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  const recovered = await moduleBuildsRepository(orm).findApproval(live.pending.id);
  await orm.execute(sql`create table public.written_after_recovery (id int)`);

  expect(await live.start()).toEqual({ build: live.previous.build });
  expect(await live.start()).toEqual({ build: live.previous.build });

  expect(await tableExists(orm, "written_after_recovery")).toBe(true);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual(recovered);
});

test("a later release activates with the next order and confirms", async ({ orm, databaseUrl }) => {
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  const next = await requestRelease(orm, live.previous);

  const started = await live.start();

  expect(started.release).toEqual({
    releaseId: next.releaseId,
    approvedBuildId: next.id,
    buildDigest: next.buildDigest,
    activationOrder: 2n,
  });
  await expect(live.confirm(started.release!)).resolves.toBe("register schedules");
});

test.for(["missing", "damaged"] as const)(
  "refuses to recover from a %s backup and changes nothing",
  async (condition, { orm, databaseUrl }) => {
    const live = await releaseTo(orm, databaseUrl);
    await live.activateAndFail();
    await addResidue(orm);
    const archive = join(live.dataDir, "backups", `${live.pending.releaseId}.dump`);
    if (condition === "missing") await unlink(archive);
    else await appendFile(archive, "x");
    const failed = await snapshot(orm);

    await expect(live.start()).rejects.toMatchObject({ reason: "BACKUP_UNVERIFIED" });

    expect(await snapshot(orm)).toEqual(failed);
  },
);

test("refuses an archive whose script commits early, as large objects do", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(sql`select pg_catalog.lo_from_bytea(0, 'live attachment')`);
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await addResidue(orm);
  const failed = await snapshot(orm);

  await expect(live.start()).rejects.toMatchObject({ reason: "RESTORE_FAILED" });

  expect(await snapshot(orm)).toEqual(failed);
});

test("refuses to restore while an event trigger exists and changes nothing", async ({
  orm,
  databaseUrl,
}) => {
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await addResidue(orm);
  await orm.execute(sql`
    create function public.note_ddl() returns event_trigger language plpgsql as 'begin end';
    create event trigger note_ddl on ddl_command_start execute function public.note_ddl();
  `);
  const failed = await snapshot(orm);

  await expect(live.start()).rejects.toMatchObject({ reason: "RESTORE_FAILED" });

  expect(await snapshot(orm)).toEqual(failed);
});

test("refuses to commit a restore from a session that does not hold the writer lock", async ({
  orm,
  databaseUrl,
}) => {
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await addResidue(orm);
  const failed = await snapshot(orm);
  const notWriter = {
    db: { executeSql: (text: string) => orm.execute(sql.raw(text)) },
    lost: live.writer().lost,
  };
  const restore = stockReleaseBackup({ databaseUrl, dataDir: live.dataDir, owner: notWriter });

  await expect(restore.restore(live.identity, live.reconciliation)).resolves.toBe("RESTORE_FAILED");

  expect(await snapshot(orm)).toEqual(failed);
});

test("a restore cut off by writer loss commits nothing and the next start restores once", async ({
  orm,
  databaseUrl,
}) => {
  const live = await releaseTo(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activateAndFail();
  await addResidue(orm);
  const failed = await snapshot(orm);
  const blocker = await holdTableLock(databaseUrl, "residue_items");

  const cutOff = expect(live.start()).rejects.toThrow();
  await expect.poll(() => restoreSessions(orm, true)).toBe(1);
  await live.loseWriter();
  await cutOff;
  await blocker.release();
  await expect.poll(() => restoreSessions(orm)).toBe(0);

  expect(await snapshot(orm)).toEqual(failed);
  expect(await live.start()).toEqual({ build: live.previous.build });
  expect(await liveState(orm)).toEqual(before);
});

test("a stale restore after recovery committed refuses and changes nothing", async ({
  orm,
  databaseUrl,
}) => {
  const live = await releaseTo(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  await orm.execute(sql`create table public.written_after_recovery (id int)`);
  const recovered = await snapshot(orm);
  const backup = stockReleaseBackup({ databaseUrl, dataDir: live.dataDir, owner: live.writer() });

  await expect(backup.restore(live.identity, live.reconciliation)).resolves.toBe("RESTORE_FAILED");

  expect(await snapshot(orm)).toEqual(recovered);
});

/** A confirmed build on live and a requested release of the next approval, with its real backup tools. */
async function releaseTo(orm: Orm, databaseUrl: string) {
  const previous = await seedBuildApproval(orm, ["sha256:" + "b".repeat(64)], confirmedBuild(1n));
  const pending = await requestRelease(orm, previous);
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-release-restore-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  const identity: BackupIdentity = {
    releaseId: pending.releaseId!,
    approvedBuildId: pending.id,
    buildDigest: pending.buildDigest,
    baseReleasedBuildId: previous.id,
    baseBuildDigest: previous.buildDigest,
  };
  let current: Awaited<ReturnType<typeof acquireJobOwner>> | undefined;
  const owners: { close(): Promise<void> }[] = [];
  onTestFinished(() => Promise.all(owners.map((owner) => owner.close())).then(() => undefined));
  const nextOwner = async () => {
    await current?.close();
    current = await acquireJobOwner(databaseUrl);
    owners.push(current);
    return current;
  };
  const start = async () => {
    const owner = await nextOwner();
    const logger = createLogger("silent");
    const stock = stockReleaseBackup({ databaseUrl, dataDir, owner });
    const published = createReleaseBackups(dataDir, {
      dump: (archive) => pgDump(databaseUrl, archive.fd),
      verify: () => Promise.resolve(),
    });
    return prepareSupervisedBuild({
      transact: transactor(
        { transaction: owner.ormTransaction.bind(owner) },
        createEventBus(logger),
      ),
      image: testLiveImage,
      lost: owner.lost,
      logger,
      backup: {
        refusal: () => Promise.resolve(null),
        publish: (attempt) => published.publish(attempt),
        restore: (attempt, reconciliation) => stock.restore(attempt, reconciliation),
      },
      activate: (selection, backup) => activateRequestedRelease(owner, selection, backup),
    });
  };
  return {
    previous,
    pending,
    dataDir,
    identity,
    reconciliation: {
      phase: "RELEASE_FAILED" as const,
      activationOrder: 2n,
      failure: "MIGRATION_FAILED" as const,
      failedMigration,
    },
    start,
    writer: () => current!,
    activate: async () => (await start()).release!,
    async activateAndFail() {
      const release = await start();
      const recorded = await recordReleaseFailure(current!, release.release!, {
        failure: "MIGRATION_FAILED",
        failedMigration,
      });
      expect(recorded).toBe(true);
    },
    confirm: (release: JobAdmissionRelease) =>
      current!.transaction((tx) => reconcileReleaseForJobAdmission(tx, release)),
    loseWriter: () => current!.close(),
  };
}

function requestRelease(orm: Orm, previous: Awaited<ReturnType<typeof seedBuildApproval>>) {
  return seedBuildApproval(orm, [...previous.build.packages, "sha256:" + randomHex()], {
    releaseId: randomUUID(),
    phase: "RELEASE_REQUESTED",
    releaseRequestedBy: OWNER.user!.userId,
    releaseRequestedAt: new Date("2026-01-03T00:00:00Z"),
    baseReleasedBuildId: previous.id,
    baseBuildDigest: previous.buildDigest,
  });
}

/** What a failed start leaves behind: a new schema and table, changed rows and an advanced sequence. */
async function addResidue(orm: Orm) {
  await orm.execute(sql`
    create schema candidate_only;
    create table candidate_only.notes (id int);
    create table public.residue_items (id serial primary key);
    insert into public.residue_items default values;
    update employees set first_name = 'Changed by the failed start';
    update drizzle.__drizzle_migrations set hash = 'changed' where id = 1;
    select pg_catalog.nextval('drizzle.__drizzle_migrations_id_seq');
  `);
}

/** The psql restore sessions on this database, or only those waiting for a lock. */
async function restoreSessions(orm: Orm, waitingOnLock = false) {
  const { rows } = await orm.execute(sql`
    select 1 from pg_catalog.pg_stat_activity
    where datname = pg_catalog.current_database() and application_name = 'psql'
      and (not ${waitingOnLock} or wait_event_type = 'Lock')`);
  return rows.length;
}

function randomHex() {
  return randomUUID().replaceAll("-", "").repeat(2);
}
