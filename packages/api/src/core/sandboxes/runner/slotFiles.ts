import { randomBytes } from "node:crypto";
import { chmod, chown, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:net";
import { join } from "node:path";

import { listenOnSlot } from "../helpers";
import type { RunPackage } from "./runPackages";

/** The runner is healthy while its last claim or heartbeat succeeded within this long. */
const HEALTHY_WITHIN_MS = 15_000;

/**
 * A fresh run folder with the sandbox key, 0600 in a 0700 folder, and the build's packages as
 * `packages/<hex>.tgz` with the `packages/selection.json` the child loads after handover.
 */
export async function createRunFolder(
  runsFolder: string,
  runId: string,
  { sandboxKey, packages }: { sandboxKey: string; packages: readonly RunPackage[] },
): Promise<string> {
  const folder = join(runsFolder, runId);
  await mkdir(join(folder, "secrets"), { recursive: true, mode: 0o700 });
  await writeFile(join(folder, "secrets", "encryption-key"), sandboxKey, { mode: 0o600 });
  await mkdir(join(folder, "packages"), { mode: 0o700 });
  const selection = [];
  for (const { bytes, ...entry } of packages) {
    const fileId = entry.digest.slice("sha256:".length);
    await writeFile(join(folder, "packages", `${fileId}.tgz`), bytes, { mode: 0o600 });
    selection.push({ ...entry, fileId });
  }
  await writeFile(join(folder, "packages", "selection.json"), JSON.stringify(selection), {
    mode: 0o600,
  });
  return folder;
}

/** "HEALTHY" when the last claim or heartbeat succeeded within 15 s of `now`, else "STALE". */
export async function readRunnerHealth(
  statusFile: string,
  now: Date,
): Promise<"HEALTHY" | "STALE"> {
  const contents = await readFile(statusFile, "utf8").catch(() => null);
  if (contents === null) return "STALE";
  const { at, runner } = JSON.parse(contents) as { at: string; runner?: RunnerBirth };
  if (!(now.getTime() - Date.parse(at) <= HEALTHY_WITHIN_MS)) return "STALE";
  if (runner && !(await isCurrentRunner(runner))) return "STALE";
  return "HEALTHY";
}

/** Written aside and renamed, so the health check never reads a half-written file. */
export async function writeStatus(
  statusFile: string,
  at: Date,
  runner?: RunnerBirth,
): Promise<void> {
  const next = `${statusFile}.next`;
  await writeFile(next, JSON.stringify({ at: at.toISOString(), runner }), { mode: 0o600 });
  await rename(next, statusFile);
}

/** A managed heartbeat belongs to its own process even when a replacement reuses the PID. */
export async function managedRunnerBirth(): Promise<RunnerBirth> {
  const pid = process.pid;
  return { pid, started: await processStart(pid) };
}

interface RunnerBirth {
  pid: number;
  started: string;
}

async function isCurrentRunner({ pid, started }: RunnerBirth): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  return (await processStart(pid).catch(() => null)) === started;
}

async function processStart(pid: number): Promise<string> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8");
  // The command can contain spaces or parentheses. Field 22 follows its closing parenthesis.
  const ticks = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
  if (!ticks || !/^\d+$/.test(ticks)) throw new Error("Cannot identify the sandbox runner process");
  return ticks;
}

/** Creates the slot credential once, exclusively, so a restart keeps the one live reads. */
export async function ensureSlotCredential(slotFolder: string, group?: number): Promise<void> {
  const path = join(slotFolder, "slot-credential");
  try {
    await writeFile(path, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  // Also on an existing file, which a start stopped before this line left unreadable to live.
  await groupReadable(path, 0o640, group);
}

export async function readSlotCredential(
  slotFolder: string,
  signal?: AbortSignal,
): Promise<string> {
  return (await readFile(join(slotFolder, "slot-credential"), { encoding: "utf8", signal })).trim();
}

/** Listens on `socketPath` in place of a stale socket, 0660 for live's group, so only root and live connect. */
export async function listenOnSlotSocket(
  server: Server,
  socketPath: string,
  socketGroup?: number,
): Promise<void> {
  await rm(socketPath, { force: true });
  await listenOnSlot(server, { path: socketPath });
  await groupReadable(socketPath, 0o660, socketGroup);
}

/** Mode first, then the group: the runner holds no capability to change modes of files it gave away. */
export async function groupReadable(path: string, mode: number, group?: number): Promise<void> {
  await chmod(path, mode);
  if (group !== undefined) {
    await chown(path, 0, group);
  }
}
