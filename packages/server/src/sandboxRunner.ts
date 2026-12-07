// The trusted parent of a sandbox slot, run as root in its own container: `agent` or `people` runs
// that slot, `health` answers its Compose healthcheck.
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createLogger,
  importMapHash,
  loadPackagedReleaseIdentity,
  proveSandboxMigrations,
  readRunnerHealth,
  startSlotRunner,
  uidChildLauncher,
  unixSocketControlTransport,
} from "@broccoli/api";

const SLOTS_FOLDER = "/run/broccoli/slots";
const RUNNER_FOLDER = "/run/broccoli/runner";
const STATUS_FILE = join(RUNNER_FOLDER, "status.json");
/** The child's loopback port; only the runner connects to it. */
const CHILD_PORT = 3100;
/** The image's `node` group, which live runs as. */
const NODE_GID = 1000;
/** What the child gets of the runner's own environment, which the image and Compose fix. */
const PASSED_TO_CHILD = ["WEB_DIR", "NODE_ENV", "LOG_LEVEL"];

const SLOT_COMMANDS = { agent: "AGENT", people: "PEOPLE" } as const;

const [command] = process.argv.slice(2);
if (command === "health") {
  process.exitCode = (await readRunnerHealth(STATUS_FILE, new Date())) === "HEALTHY" ? 0 : 1;
} else if (command === "agent" || command === "people") {
  const slotFolder = join(SLOTS_FOLDER, command);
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
    slot: SLOT_COMMANDS[command],
    releaseIdentity: loadPackagedReleaseIdentity(import.meta.url, process.env.WEB_DIR),
    importMapHash: shellHash,
    slotFolder,
    runsFolder: join(RUNNER_FOLDER, "runs"),
    statusFile: STATUS_FILE,
    control: unixSocketControlTransport(join(slotFolder, "control.sock")),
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
  process.stderr.write("Usage: node sandboxRunner.js agent|people|health\n");
  process.exitCode = 2;
}

function entryFile(entry: string): string {
  return fileURLToPath(new URL(`./${entry}${extname(import.meta.url)}`, import.meta.url));
}
