import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import { expect, onTestFinished } from "vitest";

import {
  createReleaseBackups,
  stockReleaseBackup,
  withRemoteCopy,
} from "../../src/core/sandboxes/adapters";
import { createBuildApprovals, prepareSupervisedBuild } from "../../src/core/sandboxes/app";
import {
  activateRequestedRelease,
  type JobAdmissionRelease,
  reconcileReleaseForJobAdmission,
  recordReleaseFailure,
} from "../../src/core/sandboxes/db";
import type { BackupIdentity } from "../../src/core/sandboxes/domain";
import { user } from "../../src/core/auth";
import { transactor } from "../../src/core/db";
import { createEventBus } from "../../src/core/events";
import { instanceRepository } from "../../src/core/instance/db";
import { acquireJobOwner } from "../../src/core/jobs";
import { createLogger } from "../../src/core/logger";
import { buildApprovalDependencies } from "./buildApproval";
import { pgDump } from "./liveDatabaseState";
import {
  confirmedBuild,
  seedBuildApproval,
  seedRequestedRelease,
  testLiveImage,
} from "./sandboxBuildApproval";
import { OWNER } from "./testSecurityContext";

/** The migration failure the fixture's failed start records. */
export const RESTORE_FAILED_MIGRATION = {
  moduleId: "example",
  journal: "__example_migrations",
  migrations: ["0002_requests_unique"],
  sqlState: "23505",
};

type Remote = NonNullable<Parameters<typeof stockReleaseBackup>[0]["remote"]>;

/** When the fixture's owner requests a revert. */
const REVERT_REQUESTED_AT = new Date("2026-01-04T00:00:00Z");

/** Live's owner is `OWNER`, with a confirmed build, or none for a first release, and a requested release of the next approval, with its real backup tools. */
export async function liveWithRequestedRelease(
  orm: Orm,
  databaseUrl: string,
  {
    genesis = false,
    remote,
  }: { genesis?: boolean; remote?: (dataDir: string) => Remote | Promise<Remote> } = {},
) {
  await makeOwnerLiveOwner(orm);
  const previous = genesis
    ? null
    : await seedBuildApproval(orm, ["sha256:" + "b".repeat(64)], confirmedBuild(1n));
  const pending = await seedRequestedRelease(orm, previous, [
    "sha256:" + randomBytes(32).toString("hex"),
  ]);
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-release-restore-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  const identity: BackupIdentity = {
    releaseId: pending.releaseId!,
    approvedBuildId: pending.id,
    buildDigest: pending.buildDigest,
    baseReleasedBuildId: pending.baseReleasedBuildId,
    baseBuildDigest: pending.baseBuildDigest,
  };
  const local = createReleaseBackups(dataDir, {
    dump: (archive) => pgDump(databaseUrl, archive.fd),
    verify: () => Promise.resolve(),
  });
  const stored = await remote?.(dataDir);
  const backups = stored ? withRemoteCopy(local, stored, new AbortController().signal) : local;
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
    const stock = stockReleaseBackup({ databaseUrl, dataDir, owner, remote: stored });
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
        publish: (attempt) => backups.publish(attempt),
        publishUndo: (attempt, revertRequestedAt) =>
          backups.publishUndo(attempt, revertRequestedAt),
        restore: (attempt, reconciliation) => stock.restore(attempt, reconciliation),
      },
      activate: (selection, backup) => activateRequestedRelease(owner, selection, backup),
    });
  };
  /** Live's build approvals, able to revert with this fixture's backups. */
  const approvals = (transact: Transact) =>
    createBuildApprovals({
      ...buildApprovalDependencies(orm, transact),
      releaseIdentity: testLiveImage.releaseIdentity,
      releaseCapability: {
        transact,
        refusal: () => Promise.resolve(null),
        readBackup: (attempt) => backups.read(attempt),
      },
      clock: () => REVERT_REQUESTED_AT,
    });
  return {
    previous,
    previousBuild: previous?.build ?? { ...testLiveImage, packages: [] },
    pending,
    dataDir,
    backups,
    identity,
    /** The owner previews and confirms reverting `releaseId`. */
    async requestRevert(transact: Transact, releaseId: string) {
      const revert = approvals(transact);
      const { evidence } = await revert.revertPreview(OWNER, releaseId);
      return revert.revertRelease(OWNER, { releaseId, evidence, acknowledged: true });
    },
    reconciliation: {
      phase: "RELEASE_FAILED" as const,
      activationOrder: genesis ? 1n : 2n,
      failure: "MIGRATION_FAILED" as const,
      failedMigration: RESTORE_FAILED_MIGRATION,
    },
    start,
    writer: () => current!,
    activate: async () => (await start()).release!,
    async activateAndFail() {
      const release = await start();
      const recorded = await recordReleaseFailure(current!, release.release!, {
        failure: "MIGRATION_FAILED",
        failedMigration: RESTORE_FAILED_MIGRATION,
      });
      expect(recorded).toBe(true);
    },
    confirm: (release: JobAdmissionRelease) =>
      current!.transaction((tx) => reconcileReleaseForJobAdmission(tx, release)),
    loseWriter: () => current!.close(),
  };
}

async function makeOwnerLiveOwner(orm: Orm) {
  const { userId, email } = OWNER.user!;
  await orm.insert(user).values({ id: userId, name: "Owner", email }).onConflictDoNothing();
  const instance = instanceRepository(orm);
  await instance.setOwner(userId, (await instance.readInstance()).step);
}

/** What a failed start leaves behind: a new schema and table, changed rows and an advanced sequence. */
export async function addFailedStartResidue(orm: Orm) {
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
