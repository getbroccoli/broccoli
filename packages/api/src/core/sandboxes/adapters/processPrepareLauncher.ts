import { spawn as spawnProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { encodePrepareSeed, type PrepareExit, type PrepareLauncher } from "../ports";

/**
 * Well inside the prepare job's 10-minute expiry, so a stalled prepare is gone before a retry
 * rebuilds the database under it.
 */
const PREPARE_TIMEOUT_MS = 8 * 60_000;

/**
 * Runs prepare as a child process with only its three variables: the sandbox role's database, a
 * private data folder removed afterwards, and live's owner id. The bounded seed goes over stdin.
 * A prepare still running after `timeoutMs` is killed.
 */
export function createProcessPrepareLauncher({
  command,
  spawn = spawnProcess,
  timeoutMs = PREPARE_TIMEOUT_MS,
}: {
  command: readonly string[];
  spawn?: typeof spawnProcess;
  timeoutMs?: number;
}): PrepareLauncher {
  return {
    async run({ databaseUrl, ownerUserId, seed = { startingData: "DEMO_DATA" } }) {
      const message = encodePrepareSeed(seed);
      const dataDir = await mkdtemp(join(tmpdir(), "broccoli-prepare-"));
      try {
        const [file, ...args] = command;
        const child = spawn(file!, args, {
          env: { DATABASE_URL: databaseUrl, DATA_DIR: dataDir, PREPARE_OWNER_USER_ID: ownerUserId },
          stdio: ["pipe", "inherit", "inherit"],
        });
        const deadline = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        const closed = new Promise<PrepareExit>((resolve) => {
          child.once("close", (code, signal) => resolve({ code, signal }));
        });
        const failed = new Promise<never>((_, reject) => child.once("error", reject));
        try {
          const [exit] = await Promise.race([
            Promise.all([closed, pipeline(Readable.from([message]), child.stdin)]),
            failed,
          ]);
          return exit;
        } catch (error) {
          child.kill("SIGKILL");
          await closed;
          throw error;
        } finally {
          clearTimeout(deadline);
        }
      } finally {
        await rm(dataDir, { recursive: true, force: true });
      }
    },
  };
}
