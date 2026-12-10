import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { createTestBucket } from "#test/support";
import { createReleaseBackupMirror } from "./releaseBackupMirror";
import { createS3ObjectStorage, type ObjectStorage } from "./s3ObjectStorage";

const key = randomBytes(32);

async function setup() {
  const config = await createTestBucket();
  const storage = createS3ObjectStorage(config, "tenant-1/backups/");
  const dataDir = await mkdtemp(join(tmpdir(), "release-mirror-"));
  const folder = join(dataDir, "backups");
  await mkdir(folder, { mode: 0o700 });
  return { config, storage, folder, mirror: createReleaseBackupMirror({ folder, storage, key }) };
}

async function localBackup(folder: string, releaseId: string, prefix = "") {
  const dump = randomBytes(300_000);
  await writeFile(join(folder, `${prefix}${releaseId}.dump`), dump, { mode: 0o600 });
  await writeFile(join(folder, `${prefix}${releaseId}.json`), `{"id":"${releaseId}"}\n`, {
    mode: 0o600,
  });
  return dump;
}

it("brings a backup back after the local folder is emptied", async () => {
  const { folder, mirror } = await setup();
  const releaseId = randomUUID();
  const dump = await localBackup(folder, releaseId);
  await mirror.upload(releaseId, "release");
  await rm(join(folder, `${releaseId}.dump`));
  await rm(join(folder, `${releaseId}.json`));

  await mirror.hydrate(releaseId);

  expect(await readFile(join(folder, `${releaseId}.dump`))).toEqual(dump);
  expect(await readFile(join(folder, `${releaseId}.json`), "utf8")).toBe(`{"id":"${releaseId}"}\n`);
});

it("brings back the copy of live saved before a revert", async () => {
  const { folder, mirror } = await setup();
  const releaseId = randomUUID();
  const undo = await localBackup(folder, releaseId, "undo-");
  await mirror.upload(releaseId, "undo");
  await rm(join(folder, `undo-${releaseId}.dump`));
  await rm(join(folder, `undo-${releaseId}.json`));

  await mirror.hydrate(releaseId);

  expect(await readFile(join(folder, `undo-${releaseId}.dump`))).toEqual(undo);
});

it("brings a backup back on a fresh start, before the folder exists", async () => {
  const { folder, mirror } = await setup();
  const releaseId = randomUUID();
  const dump = await localBackup(folder, releaseId);
  await mirror.upload(releaseId, "release");
  await rm(folder, { recursive: true });

  await mirror.hydrate(releaseId);

  expect(await readFile(join(folder, `${releaseId}.dump`))).toEqual(dump);
});

it("replaces the stored copy of live when a later revert saves it again", async () => {
  const { folder, mirror } = await setup();
  const releaseId = randomUUID();
  await localBackup(folder, releaseId, "undo-");
  await mirror.upload(releaseId, "undo");
  const later = await localBackup(folder, releaseId, "undo-");
  await mirror.upload(releaseId, "undo");
  await rm(join(folder, `undo-${releaseId}.dump`));
  await rm(join(folder, `undo-${releaseId}.json`));

  await mirror.hydrate(releaseId);

  expect(await readFile(join(folder, `undo-${releaseId}.dump`))).toEqual(later);
});

it("stores the dump before its record and keeps both unreadable outside the key", async () => {
  const { storage, folder } = await setup();
  const releaseId = randomUUID();
  const dump = await localBackup(folder, releaseId);
  const puts: string[] = [];
  const recording: ObjectStorage = {
    ...storage,
    put: (name, path, signal) => (puts.push(name), storage.put(name, path, signal)),
  };

  await createReleaseBackupMirror({ folder, storage: recording, key }).upload(releaseId, "release");

  expect(puts).toEqual([`${releaseId}.dump`, `${releaseId}.json`]);
  const download = join(await mkdtemp(join(tmpdir(), "release-mirror-")), "stored");
  await storage.get(`${releaseId}.dump`, download);
  expect(await readFile(download)).not.toContain(dump.subarray(0, 64));
});

it("leaves the folder empty when the stored dump was changed", async () => {
  const { storage, folder, mirror } = await setup();
  const releaseId = randomUUID();
  await localBackup(folder, releaseId);
  await mirror.upload(releaseId, "release");
  const forged = join(await mkdtemp(join(tmpdir(), "release-mirror-")), "forged");
  await writeFile(forged, randomBytes(1000));
  await storage.put(`${releaseId}.dump`, forged);
  await rm(join(folder, `${releaseId}.dump`));
  await rm(join(folder, `${releaseId}.json`));

  await expect(mirror.hydrate(releaseId)).rejects.toThrow();

  expect(await readdir(folder)).toEqual([]);
});

it("does nothing for a backup that was never stored", async () => {
  const { folder, mirror } = await setup();

  await mirror.hydrate(randomUUID());

  expect(await readdir(folder)).toEqual([]);
});

it("removes the stored backup", async () => {
  const { folder, mirror } = await setup();
  const releaseId = randomUUID();
  await localBackup(folder, releaseId);
  await mirror.upload(releaseId, "release");
  await rm(join(folder, `${releaseId}.dump`));
  await rm(join(folder, `${releaseId}.json`));

  await mirror.remove(releaseId);
  await mirror.hydrate(releaseId);

  expect(await readdir(folder)).toEqual([]);
});

it("reports whether the storage can be reached", async () => {
  const { config, storage } = await setup();
  const refused = createS3ObjectStorage({ ...config, secretAccessKey: "wrong" }, "tenant-1/");
  const missing = createS3ObjectStorage({ ...config, bucket: "no-such-bucket" }, "tenant-1/");

  expect(await storage.reachable()).toBe(true);
  expect(await refused.reachable()).toBe(false);
  expect(await missing.reachable()).toBe(false);
});
