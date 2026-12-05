import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chown, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { ClaimedRun } from "../app";

/** The uid and gid every sandbox child runs as: no passwd entry, no supplementary groups. */
export const SANDBOX_CHILD_UID = 10001;

/**
 * Run as the child's uid: a signal to -1 reaches exactly that uid's processes, then its files in
 * the shared scratch folders go, so nothing passes to the next run. Sticky folders let it remove
 * only its own.
 */
const KILL_AND_WIPE = `
try { process.kill(-1, "SIGKILL") } catch {}
const { readdirSync, rmSync } = require("node:fs");
for (const folder of ["/tmp", "/dev/shm"]) {
  try {
    for (const name of readdirSync(folder)) {
      try { rmSync(folder + "/" + name, { recursive: true, force: true }) } catch {}
    }
  } catch {}
}`;

/** How a child ended: an exit code, or the signal that killed it. */
export interface ChildExit {
  code: number | null;
  signal: string | null;
}

/** Starts and kills a slot's untrusted child. */
export interface ChildLauncher {
  /** Makes `folder` the child's: production chowns it to the child's uid. */
  handOver(folder: string): Promise<void>;
  start(env: Record<string, string>, cwd: string): { pid: number; exited: Promise<ChildExit> };
  /** Kills every process the launcher started, including ones that left the group. */
  killAll(): Promise<void>;
  /** How many of those processes are still alive. */
  remaining(): Promise<number>;
}

/**
 * The production launcher, for a parent running as root: `command` runs as uid and gid 10001,
 * detached. `killAll` kills every process of that uid, so a child that left its group dies too.
 */
export function uidChildLauncher(command: readonly string[]): ChildLauncher {
  const asChild = { uid: SANDBOX_CHILD_UID, gid: SANDBOX_CHILD_UID };
  return {
    async handOver(folder) {
      // Modes are set before the folder is given away: changing them afterwards needs FOWNER.
      for (const path of await walk(folder)) {
        await chown(path, SANDBOX_CHILD_UID, SANDBOX_CHILD_UID);
      }
    },
    start(env, cwd) {
      const child = spawn(command[0]!, command.slice(1), {
        ...asChild,
        env,
        cwd,
        detached: true,
        stdio: ["ignore", "inherit", "inherit"],
      });
      const exited = once(child, "exit").then(([code, signal]) => ({
        code: code as number | null,
        signal: signal as string | null,
      }));
      if (child.pid === undefined) {
        void exited.catch(() => {});
        throw new Error("Sandbox child did not start");
      }
      return { pid: child.pid, exited };
    },
    killAll() {
      spawnSync(process.execPath, ["-e", KILL_AND_WIPE], {
        ...asChild,
        env: {},
        stdio: "ignore",
      });
      return Promise.resolve();
    },
    async remaining() {
      let count = 0;
      for (const name of await readdir("/proc")) {
        // The status file's real uid, since a non-dumpable process's folder shows as root's.
        const status = /^\d+$/.test(name)
          ? await readFile(join("/proc", name, "status"), "utf8").catch(() => "")
          : "";
        if (Number(/^Uid:\s+(\d+)/m.exec(status)?.[1]) === SANDBOX_CHILD_UID) count++;
      }
      return count;
    },
  };
}

/** The child's whole environment: its run, its database and folder, its port, and `extra`. */
export function childEnvironment(
  run: ClaimedRun,
  {
    databaseUrl,
    folder,
    childPort,
    extra,
  }: { databaseUrl: string; folder: string; childPort: number; extra?: Record<string, string> },
): Record<string, string> {
  return {
    // First, so none of them replaces the run's own values.
    ...extra,
    BROCCOLI_MODE: "sandbox",
    SANDBOX_ID: run.sandboxId,
    SANDBOX_RUN_ID: run.id,
    SANDBOX_NAME: run.name,
    SANDBOX_RELEASE: run.build.release,
    DATABASE_URL: databaseUrl,
    DATA_DIR: folder,
    PORT: String(childPort),
  };
}

async function walk(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true });
  // Deepest first, so the folder itself is given away last.
  return [...entries.map((entry) => join(folder, entry)).reverse(), folder];
}
