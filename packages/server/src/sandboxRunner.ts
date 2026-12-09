// The trusted parent of a sandbox slot, run as root in its own container.
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createLogger,
  importMapHash,
  loadPackagedReleaseIdentity,
  ManagedCleanupFailed,
  MANAGED_RUNS_FOLDER,
  proveSandboxMigrations,
  readRunnerHealth,
  removeSandboxUidResidue,
  SANDBOX_SLOT_FOLDER,
  SLOT_NAMES,
  startSlotRunner,
  uidChildLauncher,
  unixSocketControlTransport,
  type SandboxSlot,
} from "@getbroccoli/api";

const RUNNER_FOLDER = "/run/broccoli/runner";
const STATUS_FILE = join(RUNNER_FOLDER, "status.json");
/** The child's loopback port; only the runner connects to it. */
const CHILD_PORT = 3100;
/** The image's `node` group, which live runs as. */
const NODE_GID = 1000;
/** What the child gets of the runner's own environment, which the image and Compose fix. */
const PASSED_TO_CHILD = ["WEB_DIR", "NODE_ENV", "LOG_LEVEL"];

const CLEANUP = "cleanup-managed-residue";
const [command, ...args] = process.argv.slice(2);
const runnerOptions = runnerOptionsOf(command, args);

if (command === "health" && args.length === 0) {
  process.exitCode = (await readRunnerHealth(STATUS_FILE, new Date())) === "HEALTHY" ? 0 : 1;
} else if (command === CLEANUP && args.length === 0) {
  process.exitCode = await removeSandboxUidResidue();
} else if (runnerOptions) {
  const { slot, databaseHost } = runnerOptions;
  const slotFolder = join(SANDBOX_SLOT_FOLDER, SLOT_NAMES[slot]);
  const logger = createLogger("info");
  // The runner's own copy of the web shell, never the child's; without exactly one import map it
  // stops before it claims a run.
  const shellHash = await readFile(join(process.env.WEB_DIR ?? "", "index.html"), "utf8")
    .then(importMapHash)
    .catch((error: unknown) => {
      logger.fatal(
        {
          file: "index.html",
          code: (error as NodeJS.ErrnoException).code ?? "NO_SINGLE_IMPORT_MAP",
        },
        "Runner stopped: the web shell can't be read or lacks exactly one import map",
      );
      process.exit(1);
    });
  const runner = await startSlotRunner({
    slot,
    releaseIdentity: loadPackagedReleaseIdentity(import.meta.url, process.env.WEB_DIR),
    importMapHash: shellHash,
    slotFolder,
    statusFile: STATUS_FILE,
    ...(databaseHost === undefined
      ? {
          control: unixSocketControlTransport(join(slotFolder, "control.sock")),
          runsFolder: MANAGED_RUNS_FOLDER,
        }
      : {
          managed: {
            databaseHost,
            cleanupCommand: [
              process.execPath,
              ...process.execArgv,
              fileURLToPath(import.meta.url),
              CLEANUP,
            ] as const,
          },
        }),
    launcher: uidChildLauncher([process.execPath, ...process.execArgv, entryFile("main")]),
    proveMigrations: (packages, databaseUrl, signal) =>
      proveSandboxMigrations(
        [
          process.execPath,
          ...process.execArgv,
          entryFile("sandboxPrepare"),
          "--declared-migrations",
        ],
        packages,
        databaseUrl,
        signal,
      ),
    childPort: CHILD_PORT,
    childCommandEnv: Object.fromEntries(
      PASSED_TO_CHILD.flatMap((name) => {
        const value = process.env[name];
        return value === undefined ? [] : [[name, value]];
      }),
    ),
    socketGroup: NODE_GID,
    logger,
  }).catch((error: unknown) => {
    if (!(error instanceof ManagedCleanupFailed)) {
      logger.error(
        { slot, outcome: "START_FAILED", err: (error as Error).name },
        "Sandbox runner could not start",
      );
    }
    process.exit(1);
  });
  process.once("SIGTERM", () => void runner.stop());
  // One run per process: exiting ends the container's whole process tree, and Compose restarts it.
  runner.retired.then(
    () => process.exit(0),
    (error: unknown) => {
      logger.error({ err: (error as Error).name }, "Runner failed");
      process.exit(1);
    },
  );
} else {
  process.stderr.write(
    "Usage: node sandboxRunner.js agent|people [--managed --database-host <IP>] or second-people --managed --database-host <IP> or health\n",
  );
  process.exitCode = 2;
}

function runnerOptionsOf(
  command: string | undefined,
  args: string[],
): { slot: SandboxSlot; databaseHost?: string } | null {
  const slot = (Object.keys(SLOT_NAMES) as SandboxSlot[]).find(
    (slot) => SLOT_NAMES[slot] === command,
  );
  if (!slot) return null;
  if (args.length === 0 && slot !== "SECOND_PEOPLE") return { slot };
  const [managed, flag, databaseHost] = args;
  if (
    args.length !== 3 ||
    managed !== "--managed" ||
    flag !== "--database-host" ||
    databaseHost === undefined ||
    !isIP(databaseHost) ||
    databaseHost.includes("%")
  )
    return null;
  return { slot, databaseHost };
}

function entryFile(entry: string): string {
  return fileURLToPath(new URL(`./${entry}${extname(import.meta.url)}`, import.meta.url));
}
