import { spawn } from "node:child_process";
import { once } from "node:events";
import { chown, readdir } from "node:fs/promises";
import { join } from "node:path";

import type { ClaimedRun } from "../app";

/** The uid and gid every sandbox child runs as: no passwd entry, no supplementary groups. */
export const SANDBOX_CHILD_UID = 10001;

/** How a child ended: an exit code, or the signal that killed it. */
export interface ChildExit {
  code: number | null;
  signal: string | null;
}

/** Starts a slot's untrusted child. */
export interface ChildLauncher {
  /** Makes `folder` the child's: production chowns it to the child's uid. */
  handOver(folder: string): Promise<void>;
  start(env: Record<string, string>, cwd: string): StartedChild;
}

export interface StartedChild {
  pid: number;
  exited: Promise<ChildExit>;
  /** Kills the child's own process group while the child is still running; afterwards does nothing. */
  stop(): void;
}

/**
 * The production launcher, for a parent running as root: `command` runs as uid and gid 10001,
 * detached, so it leads a process group of its own. Anything that leaves that group dies with the
 * runner's container, which the runner retires after every run.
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
      const pid = child.pid;
      if (pid === undefined) {
        void exited.catch(() => {});
        throw new Error("Sandbox child did not start");
      }
      return {
        pid,
        exited,
        stop: () => {
          // Only while unreaped: until then the group id is the child's and no one else's.
          if (child.exitCode === null && child.signalCode === null) process.kill(-pid, "SIGKILL");
        },
      };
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
