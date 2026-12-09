import { createHash } from "node:crypto";
import {
  type FileHandle,
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";

import { createReleaseBackups } from "./releaseBackups";

it("publishes a private archive and a matching completed-backup record", async () => {
  const dir = await dataDirectory();
  const backups = createReleaseBackups(dir, archivePorts(original));
  const expected = {
    ...identity,
    formatVersion: 1,
    archiveBytes: original.length,
    archiveDigest: `sha256:${createHash("sha256").update(original).digest("hex")}`,
  };

  expect(await backups.publish(identity)).toEqual(expected);
  expect(await createReleaseBackups(dir, archivePorts(original)).read(identity)).toEqual(expected);
  const folder = join(dir, "backups");
  const archive = join(folder, `${identity.releaseId}.dump`);
  const record = join(folder, `${identity.releaseId}.json`);
  expect(await readFile(archive)).toEqual(original);
  expect(JSON.parse(await readFile(record, "utf8"))).toEqual(expected);
  expect((await stat(folder)).mode & 0o777).toBe(0o700);
  expect((await stat(archive)).mode & 0o777).toBe(0o600);
  expect((await stat(record)).mode & 0o777).toBe(0o600);
});

it("reuses the verified backup when there is no space for a second dump", async () => {
  const dir = await dataDirectory();
  const published = await createReleaseBackups(dir, archivePorts(original)).publish(identity);
  const retry = createReleaseBackups(dir, {
    ...archivePorts(replacement),
    beforeDump: () => Promise.reject(new Error("No space for another dump")),
  });

  expect(await retry.publish(identity)).toEqual(published);
  expect(await readFile(join(dir, "backups", `${identity.releaseId}.dump`))).toEqual(original);
  expect(await retry.read(identity)).toEqual(published);
});

it("propagates the capacity refusal before dumping when only an orphan archive exists", async () => {
  const dir = await dataDirectory();
  const folder = join(dir, "backups");
  await mkdir(folder, { mode: 0o700 });
  await writeFile(join(folder, `${identity.releaseId}.dump`), original, { mode: 0o600 });
  const ports = archivePorts(replacement);
  const dump = vi.fn(ports.dump);
  const full = new Error("No space for another dump");
  const backups = createReleaseBackups(dir, {
    ...ports,
    dump,
    beforeDump: () => Promise.reject(full),
  });

  await expect(backups.publish(identity)).rejects.toBe(full);
  expect(dump).not.toHaveBeenCalled();
  expect(await backups.read(identity)).toBeNull();
  expect(await readdir(folder)).not.toContain(`${identity.releaseId}.json`);
});

it("reclaims interrupted staging before writing the next backup and preserves other files", async () => {
  const dir = await dataDirectory();
  const initial = createReleaseBackups(dir, archivePorts(original));
  const completed = await initial.publish(identity);
  const folder = join(dir, "backups");
  const staging = await mkdtemp(join(folder, `.${identity.releaseId}-`));
  await link(join(folder, `${identity.releaseId}.dump`), join(staging, "archive"));
  const notes = join(folder, ".notes");
  await mkdir(notes);
  await writeFile(join(notes, "note.txt"), "keep");
  const next = { ...identity, releaseId: "1f54f8d3-ed63-4ccb-8d7f-59e755a2254c" };
  const backups = createReleaseBackups(dir, {
    ...archivePorts(replacement),
    async dump(archive) {
      expect(await readdir(folder)).not.toContain(basename(staging));
      await archive.writeFile(replacement);
    },
  });

  const published = await backups.publish(next);
  expect(await backups.read(next)).toEqual(published);
  expect(await backups.read(identity)).toEqual(completed);
  expect(await readFile(join(notes, "note.txt"), "utf8")).toBe("keep");
});

it("leaves no completed record when the archive fails verification", async () => {
  const dir = await dataDirectory();
  const backups = createReleaseBackups(dir, archivePorts(Buffer.from("incomplete")));

  await expect(backups.publish(identity)).rejects.toThrow();
  expect(await backups.read(identity)).toBeNull();
  await expect(stat(join(dir, "backups", `${identity.releaseId}.json`))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

it("refuses a readable archive of the same size whose digest no longer matches", async () => {
  const dir = await dataDirectory();
  const backups = createReleaseBackups(dir, archivePorts(original));
  await backups.publish(identity);
  await writeFile(join(dir, "backups", `${identity.releaseId}.dump`), replacement);

  expect(await backups.read(identity)).toBeNull();
});

it("publishes the undo backup of a revert beside the release backup", async () => {
  const dir = await dataDirectory();
  const release = await createReleaseBackups(dir, archivePorts(original)).publish(identity);
  const backups = createReleaseBackups(dir, archivePorts(replacement));
  const expected = {
    ...identity,
    formatVersion: 1,
    archiveBytes: replacement.length,
    archiveDigest: `sha256:${createHash("sha256").update(replacement).digest("hex")}`,
    revertRequestedAt,
  };

  expect(await backups.publishUndo(identity, revertRequestedAt)).toEqual(expected);
  expect(await backups.readUndo(identity, revertRequestedAt)).toEqual(expected);
  const folder = join(dir, "backups");
  expect(await readFile(join(folder, `undo-${identity.releaseId}.dump`))).toEqual(replacement);
  expect((await stat(join(folder, `undo-${identity.releaseId}.dump`))).mode & 0o777).toBe(0o600);
  expect(await backups.read(identity)).toEqual(release);
});

it("reuses the undo backup when the same revert request runs again", async () => {
  const dir = await dataDirectory();
  const published = await createReleaseBackups(dir, archivePorts(original)).publishUndo(
    identity,
    revertRequestedAt,
  );
  const retry = createReleaseBackups(dir, archivePorts(replacement));

  expect(await retry.publishUndo(identity, revertRequestedAt)).toEqual(published);
  expect(await readFile(join(dir, "backups", `undo-${identity.releaseId}.dump`))).toEqual(original);
});

it("replaces the undo backup of an earlier revert request", async () => {
  const dir = await dataDirectory();
  await createReleaseBackups(dir, archivePorts(original)).publishUndo(identity, revertRequestedAt);
  const later = "2026-01-05T00:00:00.000Z";
  const backups = createReleaseBackups(dir, archivePorts(replacement));

  const published = await backups.publishUndo(identity, later);

  expect(published).toMatchObject({ archiveBytes: replacement.length, revertRequestedAt: later });
  expect(await readFile(join(dir, "backups", `undo-${identity.releaseId}.dump`))).toEqual(
    replacement,
  );
  expect(await backups.readUndo(identity, revertRequestedAt)).toBeNull();
});

const revertRequestedAt = "2026-01-04T00:00:00.000Z";
const original = Buffer.from("backup A");
const replacement = Buffer.from("backup B");
const identity = {
  releaseId: "28ff3829-8971-43e4-8e44-f8d8a6460788",
  approvedBuildId: "be569bf5-0466-43f3-bb50-2ea813846897",
  buildDigest: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
  baseReleasedBuildId: "bbb6024f-2aaa-4fd8-aeae-d1ec412ddaee",
  baseBuildDigest: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
};

function archivePorts(bytes: Buffer) {
  return {
    dump: (archive: FileHandle) => archive.writeFile(bytes),
    async verify(archive: string) {
      const contents = await readFile(archive);
      if (!contents.equals(original) && !contents.equals(replacement)) {
        throw new Error("Incomplete archive.");
      }
    },
  };
}

async function dataDirectory() {
  const dir = await mkdtemp(join(tmpdir(), "broccoli-backups-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
