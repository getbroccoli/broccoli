import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { createLogger } from "#test/support";
import { retainReleaseBackups } from "../app";
import type { ModuleBuild } from "../db";
import { createReleaseBackups } from "./releaseBackups";

it.each([3n, null])(
  "removes only the older confirmed pair and keeps the failed release's predecessor (failed order %s)",
  async (failedOrder) => {
    const pinned = { ...released(1), activationOrder: 2n };
    const old = released(2);
    const failed = {
      ...released(6),
      phase: "RELEASE_FAILED" as const,
      failure: "START_FAILED",
      activationOrder: failedOrder,
      releasedAt: null,
      baseReleasedBuildId: pinned.id,
      baseBuildDigest: pinned.buildDigest,
    };
    const refused = {
      ...released(7),
      phase: "RELEASE_REFUSED" as const,
      failure: "BACKUP_SPACE",
      activationOrder: null,
      releasedAt: null,
    };
    const unreferenced = released(8);
    const rows = [old, released(5), failed, pinned, released(3), refused, released(4)];
    const { backup, folder, run } = await archives([...rows, unreferenced]);
    await writeFile(join(folder, "revert-safety.dump"), "safety copy");
    await writeFile(join(folder, "malformed.json"), "{");
    const expected = await files(folder);
    delete expected[old.releaseId + ".json"];
    delete expected[old.releaseId + ".dump"];

    await run([
      ...rows,
      { ...released(9), phase: null, releaseId: null, activationOrder: null, releasedAt: null },
    ]);

    expect(await files(folder)).toEqual(expected);
    expect(await backup.read(old.releaseId)).toBeNull();
    expect(await backup.read(identity(pinned))).toMatchObject({ approvedBuildId: pinned.id });
    expect(await backup.read(identity(failed))).toMatchObject({ approvedBuildId: failed.id });
  },
);

it("removes only the older confirmed pair and keeps a reverted release's backup and undo backup", async () => {
  const reverted = {
    ...released(6),
    phase: "RELEASE_REVERTED" as const,
    activationOrder: null,
    releasedAt: null,
    baseReleasedBuildId: released(5).id,
    baseBuildDigest: released(5).buildDigest,
  };
  const rows = [...confirmed, reverted];
  const { backup, folder, run } = await archives(rows);
  await backup.publishUndo(identity(reverted), "2026-01-04T00:00:00.000Z");
  const expected = await files(folder);
  delete expected[released(2).releaseId + ".json"];
  delete expected[released(2).releaseId + ".dump"];

  await run(rows);

  expect(await files(folder)).toEqual(expected);
});

it.each(["RELEASE_REQUESTED", "RELEASE_ACTIVATED"] as const)(
  "preserves every file while a release is %s",
  async (phase) => {
    const pending = {
      ...released(6),
      phase,
      activationOrder: phase === "RELEASE_REQUESTED" ? null : released(6).activationOrder,
      releasedAt: null,
    };
    const rows = [...confirmed, pending];
    const { folder, run } = await archives(rows);
    const before = await files(folder);

    await run(rows);

    expect(await files(folder)).toEqual(before);
  },
);

it.each(["missing", "damaged", "different identity"] as const)(
  "keeps older backups when a newest-three archive is %s",
  async (condition) => {
    const { folder, run } = await archives(confirmed);
    const rows = [...confirmed];
    if (condition === "missing") await unlink(join(folder, released(3).releaseId + ".dump"));
    if (condition === "damaged")
      await writeFile(join(folder, released(4).releaseId + ".dump"), "damaged");
    if (condition === "different identity") rows[3] = { ...released(5), id: released(9).id };
    const before = await files(folder);

    await run(rows);

    expect(await files(folder)).toEqual(before);
  },
);

it.each([{ releasedAt: null }, { activationOrder: null }, { activationOrder: 0n }])(
  "preserves all files when a confirmed ledger entry is corrupt (%o)",
  async (invalid) => {
    const corrupt = { ...released(6), ...invalid };
    const rows = [...confirmed, corrupt];
    const { folder, run } = await archives(rows);
    const before = await files(folder);

    await run(rows);

    expect(await files(folder)).toEqual(before);
  },
);

it("preserves an older pair whose stored predecessor differs from the ledger", async () => {
  const { folder, run } = await archives(confirmed);
  const before = await files(folder);
  const [old, ...newer] = confirmed;

  await run([{ ...old, baseReleasedBuildId: released(1).id }, ...newer]);

  expect(await files(folder)).toEqual(before);
});

it.each(["aborted", "writer unavailable"] as const)(
  "preserves all files when %s",
  async (condition) => {
    const { folder, run } = await archives(confirmed);
    const before = await files(folder);
    const stopped = new Error("Writer stopped");
    const signal =
      condition === "aborted" ? AbortSignal.abort(stopped) : new AbortController().signal;
    const requireWriter = () =>
      condition === "writer unavailable" ? Promise.reject(stopped) : Promise.resolve();

    await run(confirmed, signal, requireWriter).catch((error: unknown) =>
      expect(error).toBe(stopped),
    );

    expect(await files(folder)).toEqual(before);
  },
);

it("preserves every pair when the writer is lost on recheck before deletion", async () => {
  const { folder, run } = await archives(confirmed);
  const before = await files(folder);
  const lost = new Error("Writer lost");
  let admitted = false;
  const requireWriter = () => {
    if (admitted) return Promise.reject(lost);
    admitted = true;
    return Promise.resolve();
  };

  await run(confirmed, new AbortController().signal, requireWriter).catch((error: unknown) =>
    expect(error).toBe(lost),
  );

  expect(await files(folder)).toEqual(before);
});

type Row = Pick<
  ModuleBuild,
  | "id"
  | "releaseId"
  | "buildDigest"
  | "baseReleasedBuildId"
  | "baseBuildDigest"
  | "phase"
  | "failure"
  | "releasedAt"
  | "activationOrder"
>;

function released(index: number) {
  const suffix = String(index).padStart(12, "0");
  return {
    id: "00000000-0000-4000-8000-" + suffix,
    releaseId: "10000000-0000-4000-8000-" + suffix,
    buildDigest: "sha256:" + String(index).repeat(64),
    baseBuildDigest: "sha256:" + "0".repeat(64),
    baseReleasedBuildId: null,
    phase: "RELEASED",
    failure: null,
    releasedAt: new Date(Date.UTC(2026, 0, 10 - index)),
    activationOrder: 9007199254740990n + BigInt(index),
  } satisfies Row;
}

const confirmed = [released(2), released(3), released(4), released(5)] as const;

function identity(row: Row & { releaseId: string }) {
  return {
    releaseId: row.releaseId,
    approvedBuildId: row.id,
    buildDigest: row.buildDigest,
    baseReleasedBuildId: row.baseReleasedBuildId,
    baseBuildDigest: row.baseBuildDigest,
  };
}

async function archives(rows: readonly (Row & { releaseId: string })[]) {
  const dir = await mkdtemp(join(tmpdir(), "broccoli-retention-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const bytes = Buffer.from("synthetic release backup");
  const backup = createReleaseBackups(dir, {
    dump: (file) => file.writeFile(bytes),
    async verify(path) {
      expect(await readFile(path)).toEqual(bytes);
    },
  });
  for (const row of rows) await backup.publish(identity(row));
  return {
    backup,
    folder: join(dir, "backups"),
    run: (
      ledger: readonly Row[],
      signal = new AbortController().signal,
      requireWriter = () => Promise.resolve(),
    ) =>
      retainReleaseBackups({
        rows: ledger,
        backup,
        signal,
        requireWriter,
        logger: createLogger("silent"),
      }),
  };
}

async function files(folder: string): Promise<Record<string, Buffer>> {
  const contents: Record<string, Buffer> = {};
  for (const name of await readdir(folder)) contents[name] = await readFile(join(folder, name));
  return contents;
}
