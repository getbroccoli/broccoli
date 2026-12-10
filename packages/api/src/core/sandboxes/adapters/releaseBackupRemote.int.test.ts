import { randomBytes } from "node:crypto";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@getbroccoli/sdk/db";

import {
  addFailedStartResidue,
  createLogger,
  expect,
  liveWithRequestedRelease,
  liveState,
  test,
} from "#test/support";
import { createTestBucket } from "#test/support";
import { managedRemoteBackups } from "./managedRemoteBackups";

const remote = async (dataDir: string) =>
  managedRemoteBackups({
    config: await createTestBucket(),
    instanceId: "tenant-1",
    dataDir,
    encryptionKey: randomBytes(32).toString("hex"),
    logger: createLogger("silent"),
  });

async function emptyFolder(dataDir: string) {
  const folder = join(dataDir, "backups");
  for (const name of await readdir(folder)) await rm(join(folder, name), { recursive: true });
}

test("puts live back after a failed release even though the folder was emptied", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl, { remote });
  const before = await liveState(orm);
  await live.activateAndFail();
  await addFailedStartResidue(orm);
  await emptyFolder(live.dataDir);

  const started = await live.start();

  expect(started).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
});

test("reads a release's backup again after the folder was emptied", async ({
  orm,
  databaseUrl,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl, { remote });
  const published = await live.backups.publish(live.identity);
  await emptyFolder(live.dataDir);

  expect(await live.backups.read(live.identity)).toEqual(published);
});

test("puts back the data from before a release when the folder was emptied before the revert", async ({
  orm,
  databaseUrl,
  transact,
}) => {
  const live = await liveWithRequestedRelease(orm, databaseUrl, { remote });
  const before = await liveState(orm);
  await live.confirm(await live.activate());
  await orm.execute(sql`create table public.written_after_release (id int)`);
  await live.requestRevert(transact, live.pending.releaseId!);
  await emptyFolder(live.dataDir);

  const started = await live.start();

  expect(started).toEqual({ build: live.previousBuild });
  expect(await liveState(orm)).toEqual(before);
});
