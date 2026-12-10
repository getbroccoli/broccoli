import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { decryptBackupFile, encryptBackupFile } from "./backupEncryption";

const key = randomBytes(32);

async function folderWith(content: Buffer) {
  const folder = await mkdtemp(join(tmpdir(), "backup-encryption-"));
  await writeFile(join(folder, "plain"), content);
  return folder;
}

it("returns the original bytes after encrypting and decrypting", async () => {
  const content = randomBytes(200_000);
  const folder = await folderWith(content);

  await encryptBackupFile(key, "name", join(folder, "plain"), join(folder, "sealed"));
  await decryptBackupFile(key, "name", join(folder, "sealed"), join(folder, "opened"));

  expect(await readFile(join(folder, "opened"))).toEqual(content);
  expect(await readFile(join(folder, "sealed"))).not.toContain(content.subarray(0, 64));
});

it("refuses a changed byte", async () => {
  const folder = await folderWith(randomBytes(1000));
  await encryptBackupFile(key, "name", join(folder, "plain"), join(folder, "sealed"));
  const sealed = await readFile(join(folder, "sealed"));
  sealed.writeUInt8(sealed.readUInt8(100) ^ 1, 100);
  await writeFile(join(folder, "sealed"), sealed);

  await expect(
    decryptBackupFile(key, "name", join(folder, "sealed"), join(folder, "opened")),
  ).rejects.toThrow();
});

it("refuses another key", async () => {
  const folder = await folderWith(randomBytes(1000));
  await encryptBackupFile(key, "name", join(folder, "plain"), join(folder, "sealed"));

  await expect(
    decryptBackupFile(randomBytes(32), "name", join(folder, "sealed"), join(folder, "opened")),
  ).rejects.toThrow();
});

it("refuses an object stored under another name", async () => {
  const folder = await folderWith(randomBytes(1000));
  await encryptBackupFile(key, "name", join(folder, "plain"), join(folder, "sealed"));

  await expect(
    decryptBackupFile(key, "other", join(folder, "sealed"), join(folder, "opened")),
  ).rejects.toThrow();
});
