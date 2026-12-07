import { createHash, randomUUID } from "node:crypto";
import { type FileHandle, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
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
import { prepareSupervisedBuild } from "../app";
import { activateRequestedRelease, moduleBuildsRepository } from "../db";
import { createReleaseBackups } from "./releaseBackups";

test.for(["full with a completed backup", "full without a backup", "dump error"] as const)(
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
    const completed =
      scenario === "full with a completed backup" ? await backups.publish(identity) : null;
    hasSpace = scenario === "dump error";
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
    const folder = join(dir, "backups");
    expect(await backups.read(identity)).toEqual(completed);
    if (scenario === "full with a completed backup") {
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
      expect((await readdir(folder)).sort()).toEqual([`${releaseId}.dump`, `${releaseId}.json`]);
    } else {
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
