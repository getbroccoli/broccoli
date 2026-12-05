import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chown, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import type { ClaimedRun } from "../app";

/** The uid and gid every sandbox child runs as: no passwd entry, no supplementary groups. */
export const SANDBOX_CHILD_UID = 10001;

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
      // A signal to -1 from the child's own uid reaches exactly that uid's processes.
      spawnSync(process.execPath, ["-e", "try { process.kill(-1, 'SIGKILL') } catch {}"], {
        ...asChild,
        env: {},
        stdio: "ignore",
      });
      return Promise.resolve();
    },
    async remaining() {
      let count = 0;
      for (const name of await readdir("/proc")) {
        if (/^\d+$/.test(name)) {
          const owner = await stat(join("/proc", name)).then(
            ({ uid }) => uid,
            () => null,
          );
          if (owner === SANDBOX_CHILD_UID) count++;
        }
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
    BROCCOLI_MODE: "sandbox",
    SANDBOX_ID: run.sandboxId,
    SANDBOX_RUN_ID: run.id,
    SANDBOX_NAME: run.name,
    SANDBOX_RELEASE: run.build.release,
    DATABASE_URL: databaseUrl,
    DATA_DIR: folder,
    PORT: String(childPort),
    ...extra,
  };
}

async function walk(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true });
  // Deepest first, so the folder itself is given away last.
  return [...entries.map((entry) => join(folder, entry)).reverse(), folder];
}
