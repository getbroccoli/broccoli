import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { chmod, mkdir, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Readable } from "node:stream";
import type { Logger } from "@getbroccoli/sdk";
import { z } from "zod";

import { type LogPage, type LogQuery, runnerLogEntrySchema, sandboxLogModule } from "../domain";
import { type LogBuffer, type LogBufferSnapshot, MAX_LOG_ENTRIES, readLogPage } from "./logBuffer";

/**
 * The most a snapshot's encoded JSON takes: its entries hold at most 16 MiB of text, which JSON
 * escaping expands sixfold, plus the envelope around them.
 */
const MAX_SNAPSHOT_BYTES = 96 * 1024 * 1024 + 4 * 1024;
/** A child's pipe that has not ended when it exits still gets this long to deliver its last bytes. */
const PIPE_DRAIN_MS = 500;

const snapshotEntrySchema = z.strictObject({
  entry: runnerLogEntrySchema,
  moduleId: sandboxLogModule.nullable(),
});

const savedEndedRunLogsSchema = z.strictObject({
  runId: z.uuid(),
  packageCheck: z.literal(true).optional(),
  entries: z.array(snapshotEntrySchema).max(MAX_LOG_ENTRIES),
  evicted: z.number().int().nonnegative(),
});

type SavedSnapshot = z.infer<typeof savedEndedRunLogsSchema>;

/** The decoded snapshots, so simultaneous reads of one archive decode it once. */
const decodedSnapshots = new Map<string, Promise<SavedSnapshot | null>>();

/**
 * Keeps `snapshot` for live to read after the run ends, in root-only `archiveFolder`: one bounded
 * file per run, written aside and renamed so a reader never meets a half-written one.
 */
export async function saveEndedRunLogs(
  archiveFolder: string,
  runId: string,
  snapshot: LogBufferSnapshot & { packageCheck?: true },
): Promise<void> {
  await mkdir(archiveFolder, { recursive: true, mode: 0o700 });
  // The mount's own mode decides a fresh folder's; the runner's reads need this one root-only.
  await chmod(archiveFolder, 0o700);
  const file = snapshotFile(archiveFolder, runId);
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify({ runId, ...snapshot }), { mode: 0o600 });
  await rename(temporary, file);
  decodedSnapshots.delete(file);
}

/** The ended `runId`'s retained page matching `query`, or null when it kept none. */
export async function readEndedRunLogs(
  archiveFolder: string,
  runId: string,
  query: LogQuery,
): Promise<LogPage | null> {
  const snapshot = await decodedSnapshotOf(archiveFolder, runId);
  return snapshot && readLogPage(snapshot, query);
}

/** A package check's retained lines seed its serving phase, even across a runner restart. */
export async function readPackageCheckLogs(
  archiveFolder: string,
  runId: string,
): Promise<LogBufferSnapshot | undefined> {
  const snapshot = await decodedSnapshotOf(archiveFolder, runId);
  return snapshot?.packageCheck ? snapshot : undefined;
}

/**
 * Saves the run's lines where live can still read them after its child is gone. A line its pipe
 * left without a newline is finished once the pipe drained, so the last line is not lost.
 */
export async function retainEndedLogs({
  archiveFolder,
  runId,
  logs,
  pipes = [],
  packageCheck,
  logger,
}: {
  archiveFolder: string;
  runId: string;
  logs: LogBuffer;
  /** The pipes of a child that exited; a run still going has none to wait for. */
  pipes?: readonly Readable[];
  packageCheck?: true;
  logger: Logger;
}): Promise<void> {
  await Promise.all(pipes.map(drained));
  logs.finish();
  const snapshot = logs.snapshot();
  if (snapshot.entries.length === 0) return;
  await saveEndedRunLogs(archiveFolder, runId, { ...snapshot, packageCheck }).catch(
    (error: unknown) =>
      logger.warn(
        { runId, outcome: "ENDED_LOGS_SAVE_FAILED", err: (error as Error).name },
        "Sandbox ended logs not saved",
      ),
  );
}

/** Clears other runs' logs. Package checking and serving the same run share its archive. */
export async function clearEndedLogs(
  archiveFolder: string,
  runId: string,
  logger: Logger,
): Promise<void> {
  const keep = snapshotFile(archiveFolder, runId);
  for (const file of decodedSnapshots.keys()) {
    if (file !== keep && dirname(file) === archiveFolder) decodedSnapshots.delete(file);
  }
  try {
    const files = await readdir(archiveFolder);
    for (const name of files) {
      const file = join(archiveFolder, name);
      if (file !== keep) await rm(file, { recursive: true, force: true });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    logger.warn(
      { runId, outcome: "ENDED_LOGS_CLEAR_FAILED", err: (error as Error).name },
      "Sandbox ended logs not cleared",
    );
  }
}

function decodedSnapshotOf(archiveFolder: string, runId: string): Promise<SavedSnapshot | null> {
  const file = snapshotFile(archiveFolder, runId);
  const known = decodedSnapshots.get(file);
  if (known) return known;
  const loading = loadSnapshot(file, runId);
  decodedSnapshots.set(file, loading);
  // A snapshot that could not be read is tried again, in case the runner is still writing it.
  void loading.then(
    (snapshot) => snapshot === null && decodedSnapshots.delete(file),
    () => decodedSnapshots.delete(file),
  );
  return loading;
}

/** Reads a snapshot the runner saved itself: a regular file within bounds that names this run. */
async function loadSnapshot(file: string, runId: string): Promise<SavedSnapshot | null> {
  // O_NOFOLLOW, so a symlink the runner did not write is never followed.
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null);
  if (!handle) return null;
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size > MAX_SNAPSHOT_BYTES) return null;
    const parsed = savedEndedRunLogsSchema.safeParse(JSON.parse(await handle.readFile("utf8")));
    if (!parsed.success || parsed.data.runId !== runId) return null;
    return parsed.data;
  } catch {
    return null;
  } finally {
    await handle.close();
  }
}

/** A pipe that already ended needs no wait; one that may still hold output waits briefly. */
function drained(pipe: Readable): Promise<void> {
  if (pipe.readableEnded || pipe.destroyed) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pipe.off("end", done);
      pipe.off("close", done);
      resolve();
    };
    const timer = setTimeout(done, PIPE_DRAIN_MS);
    timer.unref();
    pipe.once("end", done);
    pipe.once("close", done);
  });
}

/** One ended run's snapshot, whose file name is its run id. */
function snapshotFile(archiveFolder: string, runId: string): string {
  return join(archiveFolder, `${runId}.json`);
}
