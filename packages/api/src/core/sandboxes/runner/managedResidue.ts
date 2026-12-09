import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { type BigIntStats, constants } from "node:fs";
import { chown, lstat, open, readFile, readdir, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";

import { SANDBOX_CHILD_UID } from "./childLauncher";
import { assertCleanupMounts, sandboxIpcIds } from "./managedResiduePolicy";

/** The managed runner's own folder, root-only for writes: a sandbox uid may only traverse it. */
export const MANAGED_RUNNER_FOLDER = "/run/broccoli/runner";
export const MANAGED_RUNS_FOLDER = `${MANAGED_RUNNER_FOLDER}/runs`;

const childRoots = { "/tmp": "tmpfs", "/dev/shm": "tmpfs", "/dev/mqueue": "mqueue" };
const ipc = ["shm", "sem", "msg"] as const;
const IPC_BATCH_SIZE = 128;
const helperFailureRoots = ["sandbox uid", "/tmp", "/dev/shm", "/dev/mqueue", "/proc/sysvipc"];

export class ManagedCleanupFailed extends Error {
  constructor(readonly root: string) {
    super("Managed sandbox residue cleanup failed");
  }
}

/** Call before any runner filesystem mutation or claim. */
export async function sweepManagedResidue(
  cleanupCommand: readonly [string, ...string[]],
): Promise<void> {
  const devices = await cleanupMounts({ ...childRoots, [MANAGED_RUNS_FOLDER]: "tmpfs" });
  await requireNoSandboxProcess();
  await sweepRunnerFolder();
  // The runner owns sticky directories before removing their entries, with no FOWNER capability.
  await atRoot(MANAGED_RUNS_FOLDER, () =>
    walk(MANAGED_RUNS_FOLDER, devices[MANAGED_RUNS_FOLDER]!, deleteEntry, async (path, entry) => {
      if (entry.uid !== 0n && (entry.mode & 0o1000n) !== 0n) await chown(path, 0, 0);
    }),
  );
  await runCleanupHelper(cleanupCommand);
  await verifyResidueGone(devices);
}

/** Entry for the dedicated helper. Sticky-bit and IPC ownership are enforced as the sandbox uid. */
export async function removeSandboxUidResidue(): Promise<number> {
  try {
    await sweepAsSandbox();
    return 0;
  } catch (error) {
    const root = error instanceof ManagedCleanupFailed ? error.root : "";
    return Math.max(1, helperFailureRoots.indexOf(root) + 1);
  }
}

async function sweepAsSandbox(): Promise<void> {
  if (process.getuid?.() !== SANDBOX_CHILD_UID || process.getgid?.() !== SANDBOX_CHILD_UID) {
    throw new ManagedCleanupFailed("uid");
  }
  const devices = await cleanupMounts(childRoots);
  for (const root of Object.keys(childRoots)) {
    await atRoot(root, () =>
      walk(root, devices[root]!, async (path, entry) => {
        if (entry.uid === BigInt(SANDBOX_CHILD_UID)) await deleteEntry(path, entry);
      }),
    );
  }
  for (const kind of ipc) {
    await atRoot("/proc/sysvipc", async () => {
      const ids = await readIpcIds(kind);
      for (let offset = 0; offset < ids.length; offset += IPC_BATCH_SIZE) {
        if (
          (await exitCode("/usr/bin/ipcrm", [
            kind,
            ...ids.slice(offset, offset + IPC_BATCH_SIZE),
          ])) !== 0
        ) {
          throw new ManagedCleanupFailed("/proc/sysvipc");
        }
      }
    });
  }
}

async function cleanupMounts(roots: Record<string, string>): Promise<Record<string, bigint>> {
  const devices: Record<string, bigint> = {};
  const mountInfo = await atRoot("mountinfo", () => readFile("/proc/self/mountinfo", "utf8"));
  devices["/"] = (await atRoot("/", () => lstat("/", { bigint: true }))).dev;
  for (const [root, type] of Object.entries(roots)) {
    await atRoot(root, async () => {
      const directory = await open(
        root,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      );
      try {
        devices[root] = (await directory.stat({ bigint: true })).dev;
        const info = await readFile("/proc/self/fdinfo/" + directory.fd, "utf8");
        const id = /^mnt_id:\s+(\d+)$/m.exec(info)?.[1];
        if (!id) throw new ManagedCleanupFailed(root);
        assertCleanupMounts(mountInfo, devices, { [root]: type }, { [root]: id });
      } finally {
        await directory.close();
      }
    });
  }
  return devices;
}

async function sweepRunnerFolder(): Promise<void> {
  await atRoot(MANAGED_RUNNER_FOLDER, async () => {
    const device = (await lstat(MANAGED_RUNNER_FOLDER, { bigint: true })).dev;
    await walk(
      MANAGED_RUNNER_FOLDER,
      device,
      async (path, entry) => {
        if (entry.uid !== 0n) await deleteEntry(path, entry);
      },
      undefined,
      isRunsMount,
    );
  });
}

function isRunsMount(path: string): boolean {
  return path === MANAGED_RUNS_FOLDER;
}

async function requireNoSandboxProcess(): Promise<void> {
  await atRoot("/proc", async () => {
    const pids = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
    for (const pid of pids) {
      const status = await readFile(join("/proc", pid, "status"), "utf8").catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT" || error.code === "ESRCH") return null;
          throw error;
        },
      );
      if (status === null) continue;
      const uid = /^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+\d+$/m.exec(status);
      if (!uid || uid.slice(1).includes(String(SANDBOX_CHILD_UID))) {
        throw new ManagedCleanupFailed("/proc");
      }
    }
  });
}

async function runCleanupHelper([node, ...args]: readonly [string, ...string[]]): Promise<void> {
  const code = await exitCode(node, args, { uid: SANDBOX_CHILD_UID, gid: SANDBOX_CHILD_UID }).catch(
    () => null,
  );
  if (code !== 0)
    throw new ManagedCleanupFailed(helperFailureRoots[(code ?? 1) - 1] ?? "sandbox uid");
}

async function exitCode(
  command: string,
  args: string[],
  user?: Pick<SpawnOptions, "uid" | "gid">,
): Promise<number | null> {
  const child = spawn(command, args, { ...user, env: {}, stdio: "ignore" });
  const [code] = (await once(child, "exit")) as [number | null];
  return code;
}

async function verifyResidueGone(devices: Record<string, bigint>): Promise<void> {
  await atRoot(MANAGED_RUNNER_FOLDER, async () => {
    const device = (await lstat(MANAGED_RUNNER_FOLDER, { bigint: true })).dev;
    await walk(
      MANAGED_RUNNER_FOLDER,
      device,
      (_path, entry) => {
        if (entry.uid !== 0n) throw new ManagedCleanupFailed(MANAGED_RUNNER_FOLDER);
        return Promise.resolve();
      },
      undefined,
      isRunsMount,
    );
  });
  await atRoot(MANAGED_RUNS_FOLDER, async () => {
    if ((await readdir(MANAGED_RUNS_FOLDER)).length !== 0)
      throw new ManagedCleanupFailed(MANAGED_RUNS_FOLDER);
  });
  for (const root of Object.keys(childRoots)) {
    await atRoot(root, () =>
      walk(root, devices[root]!, (_path, entry) => {
        if (entry.uid === BigInt(SANDBOX_CHILD_UID)) throw new ManagedCleanupFailed(root);
        return Promise.resolve();
      }),
    );
  }
  await atRoot("/proc/sysvipc", async () => {
    for (const kind of ipc) {
      if ((await readIpcIds(kind)).length > 0) throw new ManagedCleanupFailed("/proc/sysvipc");
    }
  });
  await requireNoSandboxProcess();
}

async function walk(
  root: string,
  device: bigint,
  visit: (path: string, entry: BigIntStats) => Promise<void>,
  enter?: (path: string, entry: BigIntStats) => Promise<void>,
  skip?: (path: string) => boolean,
): Promise<void> {
  for (const name of await readdir(root)) {
    const path = join(root, name);
    if (skip?.(path)) continue;
    const entry = await lstat(path, { bigint: true });
    if (entry.dev !== device) throw new Error("Sandbox cleanup encountered another filesystem");
    if (entry.isDirectory()) {
      await enter?.(path, entry);
      await walk(path, device, visit, enter);
    }
    await visit(path, entry);
  }
}

function deleteEntry(path: string, entry: BigIntStats): Promise<void> {
  return entry.isDirectory() ? rmdir(path) : unlink(path);
}

async function readIpcIds(kind: (typeof ipc)[number]): Promise<string[]> {
  return sandboxIpcIds(await readFile(join("/proc/sysvipc", kind), "utf8"));
}

async function atRoot<T>(root: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch {
    throw new ManagedCleanupFailed(root);
  }
}
