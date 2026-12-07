import { randomUUID } from "node:crypto";
import type { Logger } from "@broccoli/sdk";
import type { Transact, Tx } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";

import { sandboxRepository } from "../db";
import type { PrepareLauncher, SandboxDatabases } from "../ports";
import type { RunEnding } from "./sandboxRunEnding";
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
  ending: RunEnding;
  /** The most a sandbox database may hold, and the room a new one needs. */
  sizeLimit: number;
}

export function createSandboxPreparation(
  dependencies: PreparationDependencies,
): SandboxPreparation {
  const { transact, databases, logger } = dependencies;
  return {
    prepareRun: (runId) => prepare(dependencies, runId),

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
  const { transact, databases, prepareLauncher, logger } = dependencies;
  // Persist the attempt before a database rebuild that cannot roll back with live's transaction.
  const attempt = await transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!current) return null;
    const generation = current.sandbox.preparedAt ? null : randomUUID();
    if (generation) {
      await current.runs.setMigrationWitness(runId, {
        formatVersion: 1,
        state: "PREPARING",
        preparationGeneration: generation,
      });
    }
    return { generation };
  });
  if (!attempt) return;
  const { generation } = attempt;
  let success = false;
  try {
    const opened = await openDatabase(dependencies, runId, generation);
    if (!opened) return;
    if (opened !== "OVER_SIZE_LIMIT") {
      success = true;
      if (generation) {
        const exit = await prepareLauncher.run({
          databaseUrl: databases.roleUrl(opened.sandbox.id, opened.password),
          ownerUserId: opened.sandbox.createdBy,
        });
        success = exit.code === 0;
        if (!success)
          logger.warn({ runId, code: exit.code, signal: exit.signal }, "Sandbox prepare exited");
      }
    }
  } catch (error) {
    success = false;
    // A SQLSTATE or system code only; a message can name the sandbox server.
    logger.warn({ runId, code: errorCode(error) }, "Sandbox prepare failed");
  }
  await finishPreparation(dependencies, runId, generation, success);
}

/**
 * Under the sandbox lock: rebuilds an unprepared database, or reopens a prepared one, with a fresh
 * password. Null when the run no longer waits for prepare; `OVER_SIZE_LIMIT` when the server has
 * no room for a new database, or the prepared one is above the limit.
 */
function openDatabase(
  dependencies: PreparationDependencies,
  runId: string,
  generation: string | null,
) {
  const { transact, databases, secretBox, logger, sizeLimit } = dependencies;
  return transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!isCurrentPreparation(current, generation)) return null;
    const { runs, sandbox } = current;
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

/** Publishes a fresh preparation or ends the failed attempt under the same sandbox lock. */
async function finishPreparation(
  { transact, logger, clock, ending }: PreparationDependencies,
  runId: string,
  generation: string | null,
  success: boolean,
) {
  const result = await transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!isCurrentPreparation(current, generation)) return null;
    if (!success) return ending.endIn(tx, { runId, reason: "FAILED", from: ["PREPARING"] });
    const { runs, sandbox } = current;
    if (!(await runs.moveRun(runId, ["PREPARING"], "RELEASING"))) return null;
    if (generation) {
      await runs.setPreparedAt(sandbox.id, clock());
      await runs.setMigrationWitness(runId, {
        formatVersion: 1,
        state: "PREPARED",
        preparationGeneration: generation,
      });
    }
    return sandbox.id;
  });
  if (typeof result === "string") logger.info({ runId, sandboxId: result }, "Sandbox run prepared");
  else ending.logEnded([result]);
}

async function lockPreparing(tx: Tx, runId: string) {
  const runs = sandboxRepository(tx);
  const run = await runs.findRun(runId);
  if (!run) return null;
  const sandbox = await runs.lock(run.sandboxId);
  const current = await runs.findRun(runId);
  return sandbox && current?.state === "PREPARING" && !current.endedAt
    ? { runs, sandbox, current }
    : null;
}

type LockedPreparation = Awaited<ReturnType<typeof lockPreparing>>;

function isCurrentPreparation(
  value: LockedPreparation,
  generation: string | null,
): value is NonNullable<LockedPreparation> {
  if (!value) return false;
  const witness = value.current.migrationWitness;
  return generation === null
    ? value.sandbox.preparedAt !== null
    : witness?.state === "PREPARING" && witness.preparationGeneration === generation;
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}
