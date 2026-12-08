import { createHash, randomUUID } from "node:crypto";
import {
  type FileHandle,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "@broccoli/sdk/db";
import { onTestFinished, vi } from "vitest";

import {
  acquireJobOwner,
  confirmedBuild,
  createEventBus,
  createLogger,
  expect,
  OWNER,
  seedBuildApproval,
  test,
  testLiveImage,
  transactor,
} from "#test/support";
import { LiveBuildStartupError, prepareSupervisedBuild } from "../app";
import { activateRequestedRelease, moduleBuildsRepository } from "../db";
import { syncBackupFolder } from "./releaseBackupFiles";
import { createReleaseBackups } from "./releaseBackups";

const orphanDump = "orphan dump before its completion record";

test("stops a supervised start while a committed activation awaits confirmation", async ({
  orm,
  databaseUrl,
}) => {
  const activated = await seedBuildApproval(orm, ["sha256:" + "a".repeat(64)], {
    ...confirmedBuild(1n),
    phase: "RELEASE_ACTIVATED",
    releasedAt: null,
  });
  const owner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => owner.close());
  const logger = createLogger("silent");
  const unused = () => Promise.reject(new Error("No backup or activation expected"));

  const started = prepareSupervisedBuild({
    transact: transactor({ transaction: owner.ormTransaction.bind(owner) }, createEventBus(logger)),
    image: testLiveImage,
    lost: owner.lost,
    logger,
    backup: { refusal: unused, publish: unused },
    activate: unused,
  });

  await expect(started).rejects.toBeInstanceOf(LiveBuildStartupError);
  expect(await moduleBuildsRepository(orm).findApproval(activated.id)).toEqual(activated);
});

test.for([
  "full with a completed backup",
  "full without a backup",
  "dump error",
  orphanDump,
] as const)(
  "prepares the pending release when backup storage reports %s",
  async (scenario, { orm, databaseUrl }) => {
    const previous = await seedBuildApproval(orm, ["sha256:" + "b".repeat(64)], confirmedBuild(1n));
    const releaseId = randomUUID();
    const packages = [...previous.build.packages, "sha256:" + "a".repeat(64)];
    const pending = await seedBuildApproval(orm, packages, {
      releaseId,
      phase: "RELEASE_REQUESTED",
      releaseRequestedBy: OWNER.user!.userId,
      releaseRequestedAt: new Date("2026-01-03T00:00:00Z"),
      baseReleasedBuildId: previous.id,
      baseBuildDigest: previous.buildDigest,
    });
    const identity = {
      releaseId,
      approvedBuildId: pending.id,
      buildDigest: pending.buildDigest,
      baseReleasedBuildId: previous.id,
      baseBuildDigest: previous.buildDigest,
    };
    const dir = await mkdtemp(join(tmpdir(), "broccoli-backup-startup-"));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    let hasSpace = true;
    const bytes = Buffer.from("completed release backup");
    const dump = vi.fn(async (archive: FileHandle) => {
      if (scenario === "dump error") {
        await archive.writeFile("partial");
        throw new Error("Dump interrupted");
      }
      await archive.writeFile(bytes);
    });
    const backups = createReleaseBackups(dir, {
      beforeDump: () =>
        hasSpace ? Promise.resolve() : Promise.reject(new Error("No space for another dump")),
      dump,
      async verify(path) {
        expect(await readFile(path)).toEqual(bytes);
      },
    });
    const folder = join(dir, "backups");
    const archive = join(folder, `${releaseId}.dump`);
    const existing =
      scenario === "full with a completed backup" ? await backups.publish(identity) : null;
    if (scenario === orphanDump) {
      await mkdir(folder, { mode: 0o700 });
      await syncBackupFolder(dir);
      await writeFile(archive, "orphaned release backup", { mode: 0o600, flush: true });
      await syncBackupFolder(folder);
      expect(await backups.read(identity)).toBeNull();
    }
    hasSpace = scenario === "dump error" || scenario === orphanDump;
    const owner = await acquireJobOwner(databaseUrl);
    onTestFinished(() => owner.close());
    const logger = createLogger("silent");

    const result = await prepareSupervisedBuild({
      transact: transactor(
        { transaction: owner.ormTransaction.bind(owner) },
        createEventBus(logger),
      ),
      image: testLiveImage,
      lost: owner.lost,
      logger,
      backup: {
        refusal: ({ checkSpace } = { checkSpace: true }) =>
          Promise.resolve(checkSpace && !hasSpace ? { reason: "BACKUP_SPACE" } : null),
        publish: (attempt) => backups.publish(attempt),
      },
      activate: (selection, backup) => activateRequestedRelease(owner, selection, backup),
    });

    const builds = moduleBuildsRepository(orm);
    expect(await builds.findApproval(previous.id)).toEqual(previous);
    const { rows } = await orm.execute(sql`
      select to_regclass('drizzle.__example_migrations') as journal,
             to_regclass('public.example_items') as items,
             to_regclass('public.example_requests') as requests`);
    expect(rows).toEqual([{ journal: null, items: null, requests: null }]);
    const completed = await backups.read(identity);
    if (scenario === "full with a completed backup") expect(completed).toEqual(existing);
    if (scenario === "full with a completed backup" || scenario === orphanDump) {
      expect(completed).toEqual({
        ...identity,
        formatVersion: 1,
        archiveBytes: bytes.length,
        archiveDigest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
      });
      expect(result).toEqual({
        build: pending.build,
        release: {
          releaseId,
          approvedBuildId: pending.id,
          buildDigest: pending.buildDigest,
          activationOrder: 2n,
        },
      });
      expect(await builds.findApproval(pending.id)).toEqual({
        ...pending,
        phase: "RELEASE_ACTIVATED",
        activationOrder: 2n,
      });
      expect(dump).toHaveBeenCalledTimes(1);
      expect(await readFile(archive)).toEqual(bytes);
      expect((await readdir(folder)).sort()).toEqual([`${releaseId}.dump`, `${releaseId}.json`]);
    } else {
      expect(completed).toBeNull();
      expect(result).toEqual({ build: previous.build });
      expect(await builds.findApproval(pending.id)).toEqual({
        ...pending,
        phase: "RELEASE_REFUSED",
        failure: hasSpace ? "BACKUP_FAILED" : "BACKUP_SPACE",
      });
      expect(dump).toHaveBeenCalledTimes(hasSpace ? 1 : 0);
      expect(await readdir(folder)).toEqual([]);
    }
  },
);
