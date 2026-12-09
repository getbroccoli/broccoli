import { spawn } from "node:child_process";
import { once } from "node:events";
import { chown, readdir } from "node:fs/promises";
import { get } from "node:http";
import { join } from "node:path";
import type { Readable } from "node:stream";

import type { ClaimedRun } from "../app";
import type { SandboxSlot } from "../domain";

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
  /** The child's output, which the runner keeps in its own memory, never in its log. */
  stdout: Readable;
  stderr: Readable;
}

/**
 * The production launcher, for a parent running as root: `command` runs as uid and gid 10001. The
 * runner never signals it (it has no `CAP_KILL`): the child and everything it started end with the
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
        stdio: ["ignore", "pipe", "pipe"],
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
      return { pid, exited, stdout: child.stdout, stderr: child.stderr };
    },
  };
}

/**
 * The child's whole environment: its run and slot, its database and folder, its port, the token
 * its runner reads its mail with, and `extra`.
 */
export function childEnvironment(
  run: ClaimedRun,
  {
    slot,
    databaseUrl,
    databaseHost,
    folder,
    childPort,
    readoutToken,
    extra,
  }: {
    slot: SandboxSlot;
    databaseUrl: string;
    databaseHost?: string;
    folder: string;
    childPort: number;
    readoutToken: string;
    extra?: Record<string, string>;
  },
): Record<string, string> {
  return {
    // First, so none of them replaces the run's own values.
    ...extra,
    BROCCOLI_MODE: "sandbox",
    SANDBOX_ID: run.sandboxId,
    SANDBOX_RUN_ID: run.id,
    SANDBOX_READOUT_TOKEN: readoutToken,
    SANDBOX_NAME: run.name,
    SANDBOX_RELEASE: run.build.release,
    SANDBOX_SLOT: slot,
    ...(run.origin === null ? {} : { SANDBOX_PUBLIC_URL: run.origin }),
    DATABASE_URL:
      databaseHost === undefined ? databaseUrl : withDatabaseHost(databaseUrl, databaseHost),
    DATA_DIR: folder,
    PORT: String(childPort),
  };
}

function withDatabaseHost(databaseUrl: string, host: string): string {
  const url = new URL(databaseUrl);
  url.hostname = host.includes(":") ? `[${host}]` : host;
  return url.href;
}

async function walk(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true });
  // Deepest first, so the folder itself is given away last.
  return [...entries.map((entry) => join(folder, entry)).reverse(), folder];
}

/** True once the child answers `/readyz` with 200. */
export function isChildReady(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const request = get(
      // A whole-request deadline, so a child that trickles its answer never stalls the runner.
      { host: "127.0.0.1", port, path: "/readyz", signal: AbortSignal.timeout(2_000) },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.on("error", () => resolve(false));
  });
}
