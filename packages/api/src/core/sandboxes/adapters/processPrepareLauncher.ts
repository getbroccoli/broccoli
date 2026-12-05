import { spawn as spawnProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { PrepareLauncher } from "../ports";

/**
 * Runs prepare as a child process with only its three variables: the sandbox role's database, a
 * private data folder removed afterwards, and live's owner id. Nothing of live's environment passes.
 */
export function createProcessPrepareLauncher({
  command,
  spawn = spawnProcess,
}: {
  command: readonly string[];
  spawn?: typeof spawnProcess;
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
        return await new Promise((resolve, reject) => {
          child.once("error", reject);
          child.once("exit", (code, signal) => resolve({ code, signal }));
        });
      } finally {
        await rm(dataDir, { recursive: true, force: true });
      }
    },
  };
}
