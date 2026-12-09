import { EventEmitter } from "node:events";
import { beforeEach, expect, it, vi } from "vitest";

import { createLogger } from "#test/support";
import { ManagedCleanupFailed, sweepManagedResidue } from "./managedResidue";
import { startSlotEndpoints } from "./slotEndpoints";

// Hoisted: node:fs/promises is mocked before the imports below load.
const { RUNNER, RUNS, SANDBOX_UID, mounts, files, processes, undeletable, disk, fake, captured } =
  vi.hoisted(() => {
    const dirname = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";
    const RUNNER = "/run/broccoli/runner";
    const RUNS = "/run/broccoli/runner/runs";
    const SANDBOX_UID = 10001n;

    type Entry = { uid: bigint; gid: bigint; mode: number; dev: bigint; directory: boolean };

    // The pod's mounts: /run/broccoli/runner is a world-writable emptyDir with the runs emptyDir inside.
    const mounts: Record<string, { id: number; dev: bigint }> = {
      "/tmp": { id: 21, dev: 21n },
      "/dev/shm": { id: 22, dev: 22n },
      "/dev/mqueue": { id: 23, dev: 23n },
      [RUNNER]: { id: 24, dev: 24n },
      [RUNS]: { id: 25, dev: 25n },
    };
    const mountInfo = Object.entries(mounts)
      .map(
        ([path, { id }]) =>
          `${id} 1 0:${id} / ${path} rw - ${path === "/dev/mqueue" ? "mqueue" : "tmpfs"} none rw`,
      )
      .join("\n");
    const ipcHeaders: Record<string, string> = {
      shm: "key shmid perms size cpid lpid nattch uid gid cuid cgid atime dtime ctime rss swap",
      sem: "key semid perms nsems uid gid cuid cgid otime ctime",
      msg: "key msqid perms cbytes qnum lspid lrpid uid gid cuid cgid stime rtime ctime",
    };

    const files = new Map<string, Entry>();
    const processes = new Map<string, string>();
    const undeletable = new Set<string>();
    const captured: { foldersAtStatusWrite?: object } = {};

    const disk = {
      readFile(path: string) {
        if (path === "/proc/self/mountinfo") return mountInfo;
        if (path.startsWith("/proc/self/fdinfo/")) return `mnt_id:\t${path.split("/").pop()}\n`;
        if (path.startsWith("/proc/sysvipc/")) return ipcHeaders[path.split("/").pop()!] + "\n";
        if (path.startsWith("/proc/")) return processes.get(path) ?? missing(path);
        if (path === "/run/broccoli/slot/slot-credential") return "";
        return missing(path);
      },
      readdir(path: string) {
        if (path === "/proc") return [...processes.keys()].map((status) => status.split("/")[2]);
        stat(path);
        return [...files.keys()]
          .filter((child) => dirname(child) === path)
          .map((child) => child.slice(path.length + 1));
      },
      lstat(path: string) {
        const { uid, mode, dev, directory } = stat(path);
        return { uid, mode: BigInt(mode), dev, isDirectory: () => directory };
      },
      open(path: string) {
        const { dev } = stat(path);
        return {
          fd: mounts[path]!.id,
          stat: () => Promise.resolve({ dev }),
          close: () => Promise.resolve(),
        };
      },
      chown(path: string, uid: number, gid: number) {
        Object.assign(stat(path), { uid: BigInt(uid), gid: BigInt(gid) });
      },
      chmod(path: string, mode: number) {
        const entry = stat(path);
        entry.mode = (entry.mode & ~0o7777) | mode;
      },
      unlink(path: string) {
        if (!undeletable.has(path)) {
          stat(path);
          files.delete(path);
        }
      },
      rmdir(path: string) {
        if (!undeletable.has(path)) {
          stat(path);
          files.delete(path);
        }
      },
      writeFile(path: string) {
        captured.foldersAtStatusWrite ??= [RUNNER, RUNS].map((folder) => {
          const { uid, gid, mode } = stat(folder);
          return { folder, uid, gid, mode: mode & 0o7777 };
        });
        const { dev } = stat(dirname(path));
        files.set(path, { uid: 0n, gid: 0n, mode: 0o100600, dev, directory: false });
      },
      rename(from: string, to: string) {
        files.set(to, stat(from));
        files.delete(from);
      },
    };
    // The real functions reject rather than throw.
    const fake = Object.fromEntries(
      Object.entries<(...args: never[]) => unknown>(disk).map(([name, step]) => [
        name,
        (...args: never[]) => Promise.resolve().then(() => step(...args)),
      ]),
    );

    function stat(path: string): Entry {
      return files.get(path) ?? missing(path);
    }

    function missing(path: string): never {
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }

    return {
      RUNNER,
      RUNS,
      SANDBOX_UID,
      mounts,
      files,
      processes,
      undeletable,
      disk,
      fake,
      captured,
    };
  });

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  ...fake,
}));
// The cleanup helper finds nothing of the sandbox uid left.
vi.mock("node:child_process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:child_process")>()),
  spawn: () => {
    const child = new EventEmitter();
    setImmediate(() => child.emit("exit", 0));
    return child;
  },
}));

beforeEach(() => {
  files.clear();
  processes.clear();
  undeletable.clear();
  captured.foldersAtStatusWrite = undefined;
  files.set("/", { uid: 0n, gid: 0n, mode: 0o40755, dev: 1n, directory: true });
  // How the kubelet leaves an emptyDir: world-writable, its group the pod's fsGroup.
  for (const [path, { dev }] of Object.entries(mounts))
    files.set(path, { uid: 0n, gid: 2000n, mode: 0o41777, dev, directory: true });
  files.set(`${RUNNER}/status.json`, {
    uid: 0n,
    gid: 0n,
    mode: 0o100600,
    dev: 24n,
    directory: false,
  });
});

function plant(path: string, directory = false) {
  const mode = directory ? 0o40700 : 0o100600;
  files.set(path, { uid: SANDBOX_UID, gid: SANDBOX_UID, mode, dev: 24n, directory });
}

function prepareManagedSlot() {
  return startSlotEndpoints({
    slot: "AGENT",
    importMapHash: "sha256-sample",
    slotFolder: "/run/broccoli/slot",
    statusFile: `${RUNNER}/status.json`,
    launcher: { handOver: vi.fn(), start: vi.fn() },
    childPort: 3000,
    logger: createLogger("silent"),
    managed: { databaseHost: "10.0.0.5", cleanupCommand: ["/usr/bin/node", "cleanup.js"] },
  });
}

it("removes what the sandbox uid left in the runner folder and keeps root's status file", async () => {
  plant(`${RUNNER}/status.json.next`);
  plant(`${RUNNER}/filler`, true);
  plant(`${RUNNER}/filler/blob`);

  await sweepManagedResidue(["/usr/bin/node", "cleanup.js"]);

  expect(disk.readdir(RUNNER).sort()).toEqual(["runs", "status.json"]);
});

it("refuses when an entry of the sandbox uid stays in the runner folder", async () => {
  plant(`${RUNNER}/stuck`);
  undeletable.add(`${RUNNER}/stuck`);

  const sweep = sweepManagedResidue(["/usr/bin/node", "cleanup.js"]);

  await expect(sweep).rejects.toBeInstanceOf(ManagedCleanupFailed);
  await expect(sweep).rejects.toMatchObject({ root: RUNNER });
});

it.each([
  { case: "after a clean sweep", sandboxProcess: false },
  { case: "when a sandbox process still runs", sandboxProcess: true },
])("owns the runner and runs folders, 0711, before writing status $case", async (example) => {
  if (example.sandboxProcess)
    processes.set("/proc/42/status", "Uid:\t10001\t10001\t10001\t10001\n");

  // The slot has no credential, so preparation stops after its status write and no listener starts.
  await expect(prepareManagedSlot()).rejects.toThrow();

  expect(captured.foldersAtStatusWrite).toEqual([
    { folder: RUNNER, uid: 0n, gid: 0n, mode: 0o711 },
    { folder: RUNS, uid: 0n, gid: 0n, mode: 0o711 },
  ]);
});
