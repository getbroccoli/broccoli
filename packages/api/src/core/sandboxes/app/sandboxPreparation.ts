import type { Logger } from "@broccoli/sdk";
import type { Transact } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";

import { sandboxRepository } from "../db";
import type { PrepareLauncher, SandboxDatabases } from "../ports";
import type { EndRun } from "./sandboxRunEnding";
import { randomSecret, readSandboxSecrets, sealSandboxSecrets } from "./sandboxSecrets";

/** The jobs that prepare a run's database and end a sandbox's login; every step is safe to repeat. */
export interface SandboxPreparation {
  /** Prepares the run's database and hands the run over; a failure ends the run FAILED. */
  prepareRun(runId: string): Promise<void>;
  /** Stops the sandbox's role logging in, unless a run of it is live or it was deleted. */
  endLogin(sandboxId: string): Promise<void>;
}

/** What preparation needs from live. */
interface PreparationDependencies {
  transact: Transact;
  secretBox: SecretBox;
  databases: SandboxDatabases;
  prepareLauncher: PrepareLauncher;
  logger: Logger;
  clock: () => Date;
  endRun: EndRun;
  /** The most a sandbox database may hold, and the room a new one needs. */
  sizeLimit: number;
}

export function createSandboxPreparation(
  dependencies: PreparationDependencies,
): SandboxPreparation {
  const { transact, databases, logger, endRun } = dependencies;
  return {
    async prepareRun(runId) {
      try {
        await prepare(dependencies, runId);
      } catch (error) {
        // A SQLSTATE or system code only; a message can name the sandbox server.
        logger.warn({ runId, code: errorCode(error) }, "Sandbox prepare failed");
        // Fails only a run still waiting for prepare; a throw here retries the job.
        await endRun(runId, "FAILED", ["PREPARING"]);
      }
    },

    async endLogin(sandboxId) {
      const ended = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        // A deleted sandbox's role went with it; a live run's prepare job owns the login now.
        if (!(await runs.lock(sandboxId)) || (await runs.findLiveRun(sandboxId))) {
          return false;
        }
        await databases.endLogin(sandboxId);
        return true;
      });
      if (ended) {
        logger.info({ sandboxId }, "Sandbox login ended");
      }
    },
  };
}

async function prepare(dependencies: PreparationDependencies, runId: string): Promise<void> {
  const { databases, prepareLauncher, logger, endRun } = dependencies;
  const opened = await openDatabase(dependencies, runId);
  if (opened === null) {
    return;
  }
  if (opened === "OVER_SIZE_LIMIT") {
    await endRun(runId, "FAILED", ["PREPARING"]);
    return;
  }
  const { sandbox, password } = opened;
  if (!sandbox.preparedAt) {
    const exit = await prepareLauncher.run({
      databaseUrl: databases.roleUrl(sandbox.id, password),
      ownerUserId: sandbox.createdBy,
    });
    if (exit.code !== 0) {
      logger.warn({ runId, code: exit.code, signal: exit.signal }, "Sandbox prepare exited");
      await endRun(runId, "FAILED", ["PREPARING"]);
      return;
    }
  }
  await release(dependencies, runId, sandbox.id, !sandbox.preparedAt);
}

/**
 * Under the sandbox lock: rebuilds an unprepared database, or reopens a prepared one, with a fresh
 * password. Null when the run no longer waits for prepare; `OVER_SIZE_LIMIT` when the server has
 * no room for a new database, or the prepared one is above the limit.
 */
function openDatabase(dependencies: PreparationDependencies, runId: string) {
  const { transact, databases, secretBox, logger, sizeLimit } = dependencies;
  return transact(async (tx) => {
    const runs = sandboxRepository(tx);
    const run = await runs.findRun(runId);
    if (!run) {
      return null;
    }
    const sandbox = await runs.lock(run.sandboxId);
    // Read again under the lock: an end or another attempt may have come first.
    const current = await runs.findRun(runId);
    if (!sandbox || !current || current.endedAt || current.state !== "PREPARING") {
      return null;
    }
    const sizes = { runId, sandboxId: sandbox.id, limitBytes: sizeLimit };
    if (!sandbox.preparedAt) {
      // A failed attempt's database is rebuilt, so its room counts; a refusal drops nothing.
      const leftoverBytes = (await databases.sizeBytes(sandbox.id)) ?? 0;
      const freeBytes = await databases.freeBytes();
      if (freeBytes + leftoverBytes < sizeLimit) {
        logger.warn({ ...sizes, freeBytes, leftoverBytes }, "No room for a new sandbox database");
        return "OVER_SIZE_LIMIT" as const;
      }
    } else {
      const sizeBytes = await databases.sizeBytes(sandbox.id);
      if (sizeBytes !== null && sizeBytes > sizeLimit) {
        logger.warn({ ...sizes, sizeBytes }, "Sandbox database above its size limit");
        return "OVER_SIZE_LIMIT" as const;
      }
    }
    const password = randomSecret();
    if (!sandbox.preparedAt) {
      await databases.drop(sandbox.id);
      await databases.create(sandbox.id, password);
    }
    await databases.allowLogin(sandbox.id, password);
    const secrets = readSandboxSecrets(secretBox, sandbox.secrets);
    await runs.saveSecrets(
      sandbox.id,
      sealSandboxSecrets(secretBox, { ...secrets, databasePassword: password }),
    );
    return { sandbox, password };
  });
}

/** Moves the run to RELEASING unless an end or a newer prepare attempt came first. */
async function release(
  { transact, logger, clock }: PreparationDependencies,
  runId: string,
  sandboxId: string,
  newlyPrepared: boolean,
) {
  const released = await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    await runs.lock(sandboxId);
    if (!(await runs.moveRun(runId, ["PREPARING"], "RELEASING"))) {
      return false;
    }
    if (newlyPrepared) {
      await runs.setPreparedAt(sandboxId, clock());
    }
    return true;
  });
  if (released) {
    logger.info({ runId, sandboxId }, "Sandbox run prepared");
  }
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}
