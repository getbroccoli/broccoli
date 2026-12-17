// @module-tag slow
import { randomBytes, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";

import {
  demoSandbox,
  EXAMPLE_RECORD,
  expect,
  holdTableLock,
  liveState,
  liveWithRequestedRelease,
  OWNER,
  PG_RESTORE,
  queueExampleJob,
  recordHistory,
  seedRequestedRelease,
  snapshot,
  tableExists,
  test,
} from "#test/support";
import { moduleBuildsRepository, sandboxes, sandboxRuns } from "../db";

const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

test("a start after a confirmed revert puts back the data and build from before the release", async ({
  orm,
  databaseUrl,
  seed,
  transact,
}) => {
  await seed.employees(2);
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await liveState(orm);
  await live.confirm(await live.activate());
  await orm.execute(sql`create table public.written_after_release (id int)`);
  await appendHistory(transact);
  const { release } = await live.requestRevert(transact, live.pending.releaseId!);

  const started = await live.start();

  expect(started).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...live.pending,
    phase: "RELEASE_REVERTED",
    revert: { ...release.revert, revertedAt: expect.stringMatching(ISO_TIME) as unknown },
  });
});

test("reverts one release per confirmation, down to the built-in build", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl, { genesis: true });
  const builtIn = await liveState(orm);
  await live.confirm(await live.activate());
  const first = (await moduleBuildsRepository(orm).findApproval(live.pending.id))!;
  const second = await seedRequestedRelease(orm, first, [
    "sha256:" + randomBytes(32).toString("hex"),
  ]);
  await live.confirm((await live.start()).release!);
  await live.requestRevert(transact, second.releaseId!);

  expect(await live.start()).toEqual({ build: first.build });
  expect(await live.start()).toEqual({ build: first.build });

  await live.requestRevert(transact, first.releaseId!);
  expect(await live.start()).toEqual({ build: live.previousBuild });
  expect(live.previousBuild.packages).toEqual([]);
  expect(await liveState(orm)).toEqual(builtIn);
});

test("refuses without a reset when history was recorded after the confirmation", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.confirm(await live.activate());
  const { release } = await live.requestRevert(transact, live.pending.releaseId!);
  await appendHistory(transact);
  const before = await liveState(orm);

  expect(await live.start()).toEqual({ build: live.pending.build });

  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...release,
    revert: { ...release.revert, refusal: "CHANGED_AFTER_CONFIRMATION" },
  });
  expect(await live.backups.readUndo(live.identity, release.revert!.requestedAt)).toBeNull();
});

test.for([
  ["the undo backup cannot be published", "undo", "UNDO_BACKUP_FAILED"],
  ["the backup taken before the release is gone", "archive", "PREVIOUS_BACKUP_UNAVAILABLE"],
] as const)(
  "refuses without a reset when %s",
  async ([, broken, refusal], { orm, databaseUrl, transact }) => {
    const live = await liveWithRequestedRelease(orm, databaseUrl);
    await live.confirm(await live.activate());
    const { release } = await live.requestRevert(transact, live.pending.releaseId!);
    const folder = join(live.dataDir, "backups");
    if (broken === "undo") {
      await writeFile(join(folder, `undo-${release.releaseId}.json`), "{", { mode: 0o600 });
    } else {
      await unlink(join(folder, `${release.releaseId}.dump`));
    }
    const before = await liveState(orm);

    expect(await live.start()).toEqual({ build: live.pending.build });

    expect(await liveState(orm)).toEqual(before);
    expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
      ...release,
      revert: { ...release.revert, refusal },
    });
  },
);

test("ends the restored sandbox runs and cancels the restored queued jobs", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const runId = await seedReadyRun(orm);
  await queueExampleJob(orm, databaseUrl);
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.confirm(await live.activate());
  await live.requestRevert(transact, live.pending.releaseId!);

  await live.start();

  const { rows: runs } = await orm.execute(sql`
    select state, end_reason as "endReason", credential_hash as "credentialHash",
      ended_at is not null as ended
    from sandbox_runs where id = ${runId}`);
  expect(runs).toEqual([
    { state: "ENDED", endReason: "LIVE_REVERTED", credentialHash: null, ended: true },
  ]);
  const { rows: jobs } = await orm.execute(sql`select name, state from pgboss.job`);
  expect(jobs).toEqual([{ name: "example.ran", state: "cancelled" }]);
});

test("publishes an undo backup of the discarded state before the restore", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.confirm(await live.activate());
  await orm.execute(sql`create table public.written_after_release (id int)`);
  const { release } = await live.requestRevert(transact, live.pending.releaseId!);

  await live.start();

  const { requestedAt } = release.revert!;
  expect(await live.backups.readUndo(live.identity, requestedAt)).toMatchObject({
    ...live.identity,
    revertRequestedAt: requestedAt,
  });
  const archive = join(live.dataDir, "backups", `undo-${release.releaseId}.dump`);
  const { stdout } = await promisify(execFile)(PG_RESTORE, ["--list", archive]);
  expect(stdout).toContain("written_after_release");
  expect(await tableExists(orm, "written_after_release")).toBe(false);
});

test("a revert cut off by writer loss commits nothing and the next start reverts once with the same undo backup", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  const before = await liveState(orm);
  await live.confirm(await live.activate());
  await orm.execute(sql`create table public.written_after_release (id int)`);
  const { release } = await live.requestRevert(transact, live.pending.releaseId!);
  const requested = await snapshot(orm);
  const blocker = await holdTableLock(databaseUrl, "written_after_release");

  const cutOff = expect(live.start()).rejects.toThrow();
  // The backup before the restore takes seconds on a busy runner; lock waits send no event.
  await expect.poll(() => restoresWaitingOnLock(orm), { timeout: 30_000 }).toBe(1);
  await live.loseWriter();
  await cutOff;
  await blocker.release();
  await restoreEnded(orm);
  const undo = await live.backups.readUndo(live.identity, release.revert!.requestedAt);

  expect(await snapshot(orm)).toEqual(requested);
  expect(await live.start()).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
  expect(await live.backups.readUndo(live.identity, release.revert!.requestedAt)).toEqual(undo);
});

test("refuses without a reset when the person who confirmed is no longer live's owner", async ({
  orm,
  databaseUrl,
  transact,
  seed,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.confirm(await live.activate());
  const { release } = await live.requestRevert(transact, live.pending.releaseId!);
  await seed.owner({ email: "new-owner@example.com" });
  const before = await liveState(orm);

  expect(await live.start()).toEqual({ build: live.pending.build });

  expect(await liveState(orm)).toEqual(before);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual({
    ...release,
    revert: { ...release.revert, refusal: "REQUESTER_NO_LONGER_OWNER" },
  });
  expect(await live.backups.readUndo(live.identity, release.revert!.requestedAt)).toBeNull();
});

test("later starts neither revert again nor refuse", async ({ orm, databaseUrl, transact }) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl);
  await live.confirm(await live.activate());
  await live.requestRevert(transact, live.pending.releaseId!);
  await live.start();
  const reverted = await moduleBuildsRepository(orm).findApproval(live.pending.id);
  await orm.execute(sql`create table public.written_after_revert (id int)`);

  expect(await live.start()).toEqual({ build: live.previousBuild });
  expect(await live.start()).toEqual({ build: live.previousBuild });

  expect(await tableExists(orm, "written_after_revert")).toBe(true);
  expect(await moduleBuildsRepository(orm).findApproval(live.pending.id)).toEqual(reverted);
});

function appendHistory(transact: Transact) {
  return transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [{ ...EXAMPLE_RECORD, recordId: randomUUID() }],
    }),
  );
}

async function seedReadyRun(orm: Orm) {
  const sandboxId = randomUUID();
  const runId = randomUUID();
  const build = { release: "1.0", packages: [] };
  const startedAt = new Date("2026-01-01T10:00:00Z");
  await orm.insert(sandboxes).values({
    id: sandboxId,
    name: demoSandbox.name,
    createdBy: OWNER.user!.userId,
    slot: "AGENT",
    build,
    buildDigest: "sha256:" + "c".repeat(64),
    startingData: demoSandbox.startingData,
    secrets: "sealed",
    lastUsedAt: startedAt,
  });
  await orm.insert(sandboxRuns).values({
    id: runId,
    sandboxId,
    slot: "AGENT",
    startedBy: OWNER.user!.userId,
    build,
    buildDigest: "sha256:" + "c".repeat(64),
    state: "READY",
    credentialHash: "a".repeat(64),
    startedAt,
  });
  return runId;
}

/** The psql restore sessions on this database waiting for a lock. */
async function restoresWaitingOnLock(orm: Orm) {
  const { rows } = await orm.execute(sql`
    select 1 from pg_catalog.pg_stat_activity
    where datname = pg_catalog.current_database() and application_name = 'psql'
      and wait_event_type = 'Lock'`);
  return rows.length;
}

/**
 * Waits until the cut-off restore's transaction has ended, however long its server session takes
 * to notice psql is gone: `RESTORE_PREFIX` holds this advisory lock until then.
 */
async function restoreEnded(orm: Orm) {
  await orm.execute(sql`select pg_catalog.pg_advisory_xact_lock(4346447, 5391692)`);
}
