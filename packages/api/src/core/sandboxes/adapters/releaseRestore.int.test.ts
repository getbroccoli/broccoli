import { randomBytes, randomUUID } from "node:crypto";
import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  addFailedStartResidue,
  demoSandbox,
  expect,
  holdTableLock,
  liveState,
  liveWithRequestedRelease,
  OWNER,
  RESTORE_FAILED_MIGRATION,
  seedRequestedRelease,
  snapshot,
  tableExists,
  test,
} from "#test/support";
import { moduleBuildsRepository, sandboxRepository, sandboxes } from "../db";

test("a start after a failed release puts back live's data and its previous build", async ({
  orm,
  databaseUrl,
  seed,
}) => {
  await seed.employees(3);
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activateAndFail();
  await addFailedStartResidue(orm);

  const started = await live.start();

  expect(started).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...live.pending,
    phase: "RELEASE_FAILED",
    failure: "MIGRATION_FAILED",
    failedMigration: RESTORE_FAILED_MIGRATION,
  });
});

test("puts back a first release that had no previous released build", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl, { genesis: true });
  const before = await liveState(orm);
  await live.activateAndFail();
  await addFailedStartResidue(orm);

  expect(await live.start()).toEqual({ build: live.previousBuild });

  expect(live.previousBuild.packages).toEqual([]);
  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toMatchObject({
    phase: "RELEASE_FAILED",
    activationOrder: null,
  });
});

test("puts back archive SQL that spells a restore variable unchanged", async ({
  orm,
  databaseUrl,
}) => {
  await orm.execute(sql`create table public.ranges (
    bounds int[], writer_pid int, head int[] generated always as (bounds[1:writer_pid]) stored)`);
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await columnDefaults(orm, "public.ranges");
  await live.activateAndFail();

  await live.start();

  expect(await columnDefaults(orm, "public.ranges")).toEqual(before);
});

test("recovers an activation whose start ended before recording why", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activate();
  await addFailedStartResidue(orm);

  expect(await live.start()).toEqual({ build: live.previousBuild });

  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...live.pending,
    phase: "RELEASE_FAILED",
    failure: "START_INTERRUPTED",
    failedMigration: null,
  });
});

test("later starts neither restore again nor refuse", async ({ orm, databaseUrl }) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  const recovered = await moduleBuildsRepository(orm).findApproval(live.pending.id);
  await orm.execute(sql`create table public.written_after_recovery (id int)`);

  expect(await live.start()).toEqual({ build: live.previousBuild });
  expect(await live.start()).toEqual({ build: live.previousBuild });

  expect(await tableExists(orm, "written_after_recovery")).toBe(true);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual(recovered);
});

test("a later release activates with the next order and confirms", async ({ orm, databaseUrl }) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  const next = await seedRequestedRelease(orm, live.previous, [
    "sha256:" + randomBytes(32).toString("hex"),
  ]);

  const started = await live.start();

  expect(started.release).toEqual({
    releaseId: next.releaseId,
    approvedBuildId: next.id,
    buildDigest: next.buildDigest,
    activationOrder: 2n,
  });
  await expect(live.confirm(started.release!)).resolves.toBe("register schedules");
});

test("a restore cut off by writer loss commits nothing and the next start restores once", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await liveState(orm);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  const failed = await snapshot(orm);
  const blocker = await holdTableLock(databaseUrl, "residue_items");

  const cutOff = expect(live.start()).rejects.toThrow();
  await expect.poll(() => restoreSessions(orm, true)).toBe(1);
  await live.loseWriter();
  await cutOff;
  await blocker.release();
  await expect.poll(() => restoreSessions(orm), { timeout: 10_000 }).toBe(0);

  expect(await snapshot(orm)).toEqual(failed);
  expect(await live.start()).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
});

test("undo keeps live copy off after the owner turns it off", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const repository = sandboxRepository(orm);
  await repository.setLiveCopy(true);
  await live.confirm(await live.activate());
  await repository.setLiveCopy(false);
  await live.requestRevert(transact, live.pending.releaseId!);

  await live.start();

  expect(await repository.readLiveCopy({ lock: "none" })).toBe(false);
});

test("undo clears the ready mark of the undone digest and keeps another digest's mark", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const undone = live.pending.buildDigest;
  const other = live.pending.baseBuildDigest;
  const sandbox = {
    name: demoSandbox.name,
    slot: demoSandbox.slot,
    startingData: demoSandbox.startingData,
    secrets: "sealed",
    lastUsedAt: new Date("2026-01-01T10:00:00Z"),
  };
  await orm.insert(sandboxes).values([
    {
      ...sandbox,
      id: randomUUID(),
      createdBy: OWNER.user!.userId,
      build: live.pending.build,
      buildDigest: undone,
      readyDigest: undone,
    },
    {
      ...sandbox,
      id: randomUUID(),
      createdBy: randomUUID(),
      build: live.previousBuild,
      buildDigest: other,
      readyDigest: other,
    },
  ]);
  await live.confirm(await live.activate());
  await live.requestRevert(transact, live.pending.releaseId!);

  await live.start();

  expect(
    await orm
      .select({ build: sandboxes.buildDigest, ready: sandboxes.readyDigest })
      .from(sandboxes),
  ).toEqual(
    expect.arrayContaining([
      { build: undone, ready: null },
      { build: other, ready: other },
    ]),
  );
});

async function columnDefaults(orm: Orm, table: string) {
  const { rows } = await orm.execute(sql`
    select pg_catalog.pg_get_expr(adbin, adrelid) as expression from pg_catalog.pg_attrdef
    where adrelid = pg_catalog.to_regclass(${table}) order by adnum`);
  return rows;
}

/** The psql restore sessions on this database, or only those waiting for a lock. */
async function restoreSessions(orm: Orm, waitingOnLock = false) {
  const { rows } = await orm.execute(sql`
    select 1 from pg_catalog.pg_stat_activity
    where datname = pg_catalog.current_database() and application_name = 'psql'
      and (not ${waitingOnLock} or wait_event_type = 'Lock')`);
  return rows.length;
}
