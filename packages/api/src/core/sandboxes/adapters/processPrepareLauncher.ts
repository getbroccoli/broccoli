import { spawn as spawnProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { PrepareLauncher } from "../ports";

/**
 * Well inside the prepare job's 10-minute expiry, so a stalled prepare is gone before a retry
 * rebuilds the database under it.
 */
const PREPARE_TIMEOUT_MS = 8 * 60_000;

/**
 * Runs prepare as a child process with only its three variables: the sandbox role's database, a
 * private data folder removed afterwards, and live's owner id. Nothing of live's environment passes.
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
    async run({ databaseUrl, ownerUserId }) {
      const dataDir = await mkdtemp(join(tmpdir(), "broccoli-prepare-"));
      try {
        const [file, ...args] = command;
        const child = spawn(file!, args, {
          env: { DATABASE_URL: databaseUrl, DATA_DIR: dataDir, PREPARE_OWNER_USER_ID: ownerUserId },
          stdio: ["ignore", "inherit", "inherit"],
        });
        const deadline = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        try {
          return await new Promise((resolve, reject) => {
            child.once("error", reject);
            child.once("exit", (code, signal) => resolve({ code, signal }));
          });
        } finally {
          clearTimeout(deadline);
        }
      } finally {
        await rm(dataDir, { recursive: true, force: true });
      }
    },
  };
}
