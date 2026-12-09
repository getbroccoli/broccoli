import { once } from "node:events";
import { acquireJobOwner } from "@getbroccoli/api";
import type { Orm } from "@getbroccoli/sdk/db";
import { onTestFinished, vi } from "vitest";

import {
  confirmedBuild,
  expect,
  fetchReadiness,
  optionalModules,
  seedBuildApproval,
  startTestBroccoliServer,
  test,
  testLiveImage,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Type the test's archive I/O against the private stock adapter.
import type { retainReleaseBackups, stockReleaseBackup } from "../../../api/src/core/sandboxes";

type RetentionFiles = Parameters<typeof retainReleaseBackups>[0]["backup"];
const backupsForRetention = vi.fn<() => Promise<RetentionFiles>>();

// The suite setup imports the server before this file can replace its archive I/O.
vi.hoisted(() => vi.resetModules());
vi.mock(
  "../../../api/src/core/sandboxes/adapters/stockReleasePreflight",
  async (importOriginal) => {
    const actual = await importOriginal<{ stockReleaseBackup: typeof stockReleaseBackup }>();
    return {
      ...actual,
      stockReleaseBackup: (options: Parameters<typeof stockReleaseBackup>[0]) => ({
        ...actual.stockReleaseBackup(options),
        backupsForRetention,
      }),
    };
  },
);

test("stays ready when removing an expired release backup fails", async ({ orm, databaseUrl }) => {
  const remove = vi.fn(() => Promise.reject(new Error("Cannot unlink expired archive")));
  const { running } = await startMaintenance(orm, databaseUrl, {
    read: readCompletedBackup,
    remove,
  });
  try {
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce(), { timeout: 5_000 });
    expect(await fetchReadiness(running)).toEqual({ httpStatus: 200, status: "ready" });
  } finally {
    await running.stop();
  }
});

test("shutdown cancels backup maintenance and holds the writer until the read settles", async ({
  orm,
  databaseUrl,
}) => {
  const cleanup = Promise.withResolvers<void>();
  let cancelled = false;
  const read = vi.fn<RetentionFiles["read"]>(async (_identity, signal) => {
    await Promise.race([
      once(signal, "abort").then(() => {
        cancelled = true;
      }),
      cleanup.promise,
    ]);
    await cleanup.promise;
    return null;
  });
  const close = vi.fn(() => Promise.resolve());
  const { running, owner } = await startMaintenance(
    orm,
    databaseUrl,
    {
      read,
      remove: () => Promise.resolve(),
    },
    () => ({ jobs: {}, events: {}, listen: () => Promise.resolve({ close }) }),
  );
  let stopping: Promise<void> | undefined;
  try {
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce(), { timeout: 5_000 });
    stopping = running.stop();
    await vi.waitFor(() => expect(cancelled).toBe(true), { timeout: 5_000 });
    expect(close).not.toHaveBeenCalled();
    expect((await owner.db.executeSql("select 1 as alive")).rows).toEqual([{ alive: 1 }]);
  } finally {
    cleanup.resolve();
    await (stopping ?? running.stop());
  }
  expect(close).toHaveBeenCalledOnce();
  expect(owner.lost.aborted).toBe(true);
  await expect(owner.db.executeSql("select 1")).rejects.toThrow("Job owner session lost");
});

const readCompletedBackup: RetentionFiles["read"] = (identity) =>
  Promise.resolve({
    ...identity,
    formatVersion: 1,
    archiveBytes: 1,
    archiveDigest: "sha256:" + "a".repeat(64),
  });

async function startMaintenance(
  orm: Orm,
  databaseUrl: string,
  files: RetentionFiles,
  slots?: NonNullable<Parameters<typeof startTestBroccoliServer>[1]>["slots"],
) {
  for (const order of [1n, 2n, 3n, 4n]) {
    await seedBuildApproval(orm, [], confirmedBuild(order));
  }
  backupsForRetention.mockResolvedValue(files);
  const owner = await acquireJobOwner(databaseUrl);
  onTestFinished(() => owner.close());
  const running = await startTestBroccoliServer(databaseUrl, {
    supervisedJobs: { liveRelease: () => Promise.resolve({ owner, image: testLiveImage }) },
    modules: optionalModules({ timeOff: true }),
    slots,
  });
  return { running, owner };
}
