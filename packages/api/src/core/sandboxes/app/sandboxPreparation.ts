import { randomUUID } from "node:crypto";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";

import {
  sandboxRepository,
  type SandboxRepository,
  type StoredSandbox,
  type StoredSandboxRun,
} from "../db";
import {
  type PackageBudgetRefusal,
  type RunMigrations,
  type StartingData,
  supportsSandboxPackages,
  supportsStartingData,
} from "../domain";
import {
  type LiveCopier,
  type LiveSettingsSeed,
  type ModulePackageCatalog,
  type PrepareLauncher,
  type SandboxDatabases,
  prepareSeedError,
} from "../ports";
import { copyLiveInto, copyRefusal } from "./sandboxLiveCopyPreparation";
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
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  databases: SandboxDatabases;
  prepareLauncher: PrepareLauncher;
  exportLiveSettings?: () => Promise<LiveSettingsSeed>;
  copyLive?: LiveCopier;
  packages: ModulePackageCatalog;
  migrationPlanSizeLimit?: number;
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

type PreparationOutcome = "PREPARED" | "FAILED" | PackageBudgetRefusal;

async function prepare(dependencies: PreparationDependencies, runId: string): Promise<void> {
  const { orm, transact, packages, migrationPlanSizeLimit, logger } = dependencies;
  const attempt = await beginPreparation(transact, runId);
  if (!attempt) return;
  const { generation, build, startingData } = attempt;
  let outcome: PreparationOutcome | null = "FAILED";
  let declared = false;
  try {
    const inspection = await packages.inspectFreshBuild(orm, build, {
      migrationPlanSizeLimit,
      stillCurrent: async () =>
        ownsPreparation(await sandboxRepository(orm).findRun(runId), generation),
    });
    if (inspection === "SUPERSEDED") return;
    declared = inspection === "DECLARED";
    outcome =
      inspection === "PLAN_TOO_LARGE" || inspection === "ARCHIVES_TOO_LARGE"
        ? inspection
        : await prepareDatabase(dependencies, runId, generation);
  } catch (error) {
    // A SQLSTATE or system code only; a message can name the sandbox server.
    logger.warn({ runId, code: errorCode(error) }, "Sandbox prepare failed");
  }
  if (outcome)
    await finishPreparation(dependencies, runId, generation, { outcome, declared, startingData });
}

function beginPreparation(transact: Transact, runId: string) {
  // Persist the attempt before a database rebuild that cannot roll back with live's transaction.
  return transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!current) return null;
    const generation = randomUUID();
    await current.runs.updateRun(runId, {
      migrationWitness: { formatVersion: 1, state: "PREPARING", preparationGeneration: generation },
    });
    return {
      generation,
      build: current.current.build,
      startingData: current.sandbox.startingData,
    };
  });
}

async function prepareDatabase(
  dependencies: PreparationDependencies,
  runId: string,
  generation: string,
): Promise<PreparationOutcome | null> {
  const { transact, databases, prepareLauncher, logger, copyLive } = dependencies;
  const opened = await openDatabase(dependencies, runId, generation);
  if (!opened) return null;
  if (opened === "OVER_SIZE_LIMIT") return "FAILED";
  if (opened.kept) return "PREPARED";
  const { startingData } = opened.sandbox;
  const seed =
    startingData === "FULL_SNAPSHOT"
      ? undefined
      : await readLiveSettingsSeed(dependencies, startingData);
  const databaseUrl = databases.roleUrl(opened.sandbox.id, opened.password);
  if (startingData === "FULL_SNAPSHOT") {
    // Not reachable: opening the database refused a copy with no copier.
    if (!copyLive) return "FAILED";
    const copied = await copyLiveInto(
      { ...dependencies, copyLive },
      { runId, generation, databaseUrl, opened },
    );
    if (copied !== "COPIED") return copied;
  }
  const stillOwns = await transact((tx) =>
    sandboxRepository(tx)
      .findRun(runId)
      .then((run) => ownsPreparation(run, generation)),
  );
  if (!stillOwns) return null;
  const exit = await prepareLauncher.run({
    databaseUrl,
    ownerUserId: opened.sandbox.createdBy,
    ...(startingData === "FULL_SNAPSHOT" ? { seed: { startingData } } : seed && { seed }),
  });
  if (exit.code === 0) return "PREPARED";
  logger.warn({ runId, code: exit.code, signal: exit.signal }, "Sandbox prepare exited");
  return "FAILED";
}

/**
 * Under the sandbox lock: keeps the previous run's database or rebuilds it, with a fresh password
 * either way. Null when the run no longer waits for prepare; `OVER_SIZE_LIMIT` when the server has
 * no room for a new database.
 */
function openDatabase(dependencies: PreparationDependencies, runId: string, generation: string) {
  const { transact, databases, logger, sizeLimit } = dependencies;
  return transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!isCurrentPreparation(current, generation)) return null;
    const { runs, sandbox } = current;
    // A stored mode no release supports fails closed; it never becomes demo data.
    if (sandbox.startingData === "FULL_SNAPSHOT") {
      const reason = await copyRefusal(dependencies, tx, sandbox.createdBy);
      if (reason) {
        logger.warn({ sandboxId: sandbox.id, runId, reason }, "Sandbox live copy refused");
        throw prepareSeedError("UNSUPPORTED_STARTING_DATA");
      }
    } else if (!supportsStartingData(sandbox.startingData)) {
      throw prepareSeedError("UNSUPPORTED_STARTING_DATA");
    }
    if (!supportsSandboxPackages(sandbox.startingData, sandbox.build.packages)) {
      throw prepareSeedError("UNSUPPORTED_STARTING_BUILD");
    }
    const leftover = await databases.sizeBytes(sandbox.id);
    if (current.current.startingDatabase === "KEPT_DATABASE") {
      if (leftover !== null && leftover <= sizeLimit) {
        // Ends the previous run's sessions; only the new password logs in.
        await databases.endLogin(sandbox.id);
        return { ...(await rotatePassword(dependencies, runs, sandbox)), kept: true };
      }
      // Upkeep clears `preparedAt` before it drops, so only a lost sandbox server loses it; upkeep
      // would stop a run on an oversized one again.
      logger.warn(
        { runId, sandboxId: sandbox.id, sizeBytes: leftover, limitBytes: sizeLimit },
        leftover === null ? "Kept sandbox database is gone" : "Kept sandbox database is too large",
      );
      await runs.updateRun(runId, { startingDatabase: "FRESH_DATABASE" });
      await runs.clearPreparedAt(sandbox.id);
    }
    const sizes = { runId, sandboxId: sandbox.id, limitBytes: sizeLimit };
    // The previous database is rebuilt, so its room counts; a refusal drops nothing.
    const leftoverBytes = leftover ?? 0;
    const freeBytes = await databases.freeBytes();
    if (freeBytes + leftoverBytes < sizeLimit) {
      logger.warn({ ...sizes, freeBytes, leftoverBytes }, "No room for a new sandbox database");
      return "OVER_SIZE_LIMIT" as const;
    }
    await databases.drop(sandbox.id);
    return { ...(await rotatePassword(dependencies, runs, sandbox)), kept: false };
  });
}

/** Creates the database unless it exists and lets the role log in with a fresh, saved password. */
async function rotatePassword(
  { databases, secretBox }: PreparationDependencies,
  runs: SandboxRepository,
  sandbox: StoredSandbox,
) {
  const password = randomSecret();
  await databases.create(sandbox.id, password);
  await databases.allowLogin(sandbox.id, password);
  const secrets = readSandboxSecrets(secretBox, sandbox.secrets);
  const sealedSecrets = sealSandboxSecrets(secretBox, { ...secrets, databasePassword: password });
  await runs.saveSecrets(sandbox.id, sealedSecrets);
  return { sandbox, password, sealedSecrets };
}

/** Publishes a fresh preparation or ends the failed attempt under the same sandbox lock. */
async function finishPreparation(
  { transact, logger, clock, ending }: PreparationDependencies,
  runId: string,
  generation: string,
  {
    outcome,
    declared,
    startingData,
  }: { outcome: PreparationOutcome; declared: boolean; startingData: StartingData },
) {
  const result = await transact(async (tx) => {
    const current = await lockPreparing(tx, runId);
    if (!isCurrentPreparation(current, generation)) return null;
    if (outcome !== "PREPARED") {
      return ending.endIn(tx, {
        runId,
        reason: "FAILED",
        from: ["PREPARING"],
        migrations: budgetFailure(outcome),
      });
    }
    const { runs, sandbox } = current;
    if (!(await runs.moveRun(runId, ["PREPARING"], "RELEASING"))) return null;
    await runs.setPreparedAt(sandbox.id, clock());
    await runs.updateRun(runId, {
      migrationWitness: declared
        ? { formatVersion: 1, state: "PREPARED", preparationGeneration: generation }
        : null,
    });
    return sandbox.id;
  });
  if (typeof result === "string") {
    const migrationWitness = declared ? "PREPARED" : null;
    logger.info(
      { runId, sandboxId: result, generation, migrationWitness, startingData },
      "Sandbox run prepared",
    );
  } else if (result) {
    if (outcome === "PLAN_TOO_LARGE" || outcome === "ARCHIVES_TOO_LARGE")
      logger.warn({ runId, outcome }, "Sandbox build exceeds its package budget");
    ending.logEnded([result]);
  }
}

function budgetFailure(outcome: PreparationOutcome): RunMigrations | undefined {
  if (outcome === "PLAN_TOO_LARGE")
    return { releaseStep: "START_FAILED", migrationPlanTooLarge: true };
  if (outcome === "ARCHIVES_TOO_LARGE")
    return { releaseStep: "START_FAILED", packageArchivesTooLarge: true };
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
  generation: string,
): value is NonNullable<LockedPreparation> {
  return value !== null && ownsPreparation(value.current, generation);
}

function ownsPreparation(run: StoredSandboxRun | null, generation: string): boolean {
  const witness = run?.migrationWitness;
  return (
    run?.state === "PREPARING" &&
    run.endedAt === null &&
    witness?.state === "PREPARING" &&
    witness.preparationGeneration === generation
  );
}

async function readLiveSettingsSeed(
  dependencies: PreparationDependencies,
  startingData: StartingData,
): Promise<LiveSettingsSeed | undefined> {
  if (startingData !== "LIVE_SETTINGS_WITH_DEMO_PEOPLE") return undefined;
  const seed = await dependencies.exportLiveSettings?.();
  if (seed?.startingData !== "LIVE_SETTINGS_WITH_DEMO_PEOPLE") {
    throw prepareSeedError("SEED_SOURCE_FAILED");
  }
  return seed;
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}
