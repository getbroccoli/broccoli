// @module-tag slow
import { appendFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@getbroccoli/sdk/db";

import {
  addFailedStartResidue,
  expect,
  holdTableLock,
  liveWithRequestedRelease,
  snapshot,
  test,
} from "#test/support";
import { stockReleaseBackup } from "./stockReleasePreflight";

test.for(["missing", "damaged"] as const)(
  "refuses to recover from a %s backup and changes nothing",
  async (condition, { orm, databaseUrl }) => {
    const live = await liveWithRequestedRelease(orm, databaseUrl);
    await live.activateAndFail();
    await addFailedStartResidue(orm);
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
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  const failed = await snapshot(orm);

  await expect(live.start()).rejects.toMatchObject({ reason: "RESTORE_FAILED" });

  expect(await snapshot(orm)).toEqual(failed);
});

test("refuses to restore while an event trigger exists and changes nothing", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  // A sequence advance survives the rollback, so it shows whether the trigger ever ran.
  await orm.execute(sql`
    create sequence public.ddl_seen;
    create function public.note_ddl() returns event_trigger language plpgsql
      as $$ begin perform pg_catalog.nextval('public.ddl_seen'); end $$;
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
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  const failed = await snapshot(orm);
  const notWriter = {
    db: { executeSql: (text: string) => orm.execute(sql.raw(text)) },
    lost: live.writer().lost,
  };
  const restore = stockReleaseBackup({ databaseUrl, dataDir: live.dataDir, owner: notWriter });

  await expect(restore.restore(live.identity, live.reconciliation)).resolves.toMatchObject({
    outcome: "RESTORE_FAILED",
    diagnosis: { sqlState: "BR001" },
  });

  expect(await snapshot(orm)).toEqual(failed);
});

test("a stale restore after recovery committed refuses and changes nothing", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await live.start();
  await orm.execute(sql`create table public.written_after_recovery (id int)`);
  const recovered = await snapshot(orm);
  const backup = stockReleaseBackup({ databaseUrl, dataDir: live.dataDir, owner: live.writer() });

  await expect(backup.restore(live.identity, live.reconciliation)).resolves.toMatchObject({
    outcome: "RESTORE_FAILED",
    diagnosis: { sqlState: "40001" },
  });

  expect(await snapshot(orm)).toEqual(recovered);
});

test("refuses a restore that waits too long for a lock and changes nothing", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  const failed = await snapshot(orm);
  const blocker = await holdTableLock(databaseUrl, "residue_items");
  const backup = stockReleaseBackup({ databaseUrl, dataDir: live.dataDir, owner: live.writer() });

  await expect(backup.restore(live.identity, live.reconciliation)).resolves.toMatchObject({
    outcome: "RESTORE_FAILED",
    diagnosis: { sqlState: "55P03" },
  });

  await blocker.release();
  expect(await snapshot(orm)).toEqual(failed);
}, 120_000);
