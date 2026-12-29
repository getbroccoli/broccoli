import { z } from "zod";
import { ApplicationError, fieldErrorsOf, invalidInput, type Logger } from "@getbroccoli/sdk";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { JobQueue } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ONE_PREVIEW_PER_PERSON,
  sandboxRepository,
  type StoredSandbox,
  type StoredSandboxRun,
} from "../db";
import {
  buildDigest,
  PACKAGE_BUDGET_GUIDANCE,
  requireSandboxAction,
  SANDBOX_NOT_FOUND,
  type SandboxRunState,
  type SandboxSlot,
  type SandboxStartingDatabase,
  type SlotSites,
  type StartingData,
} from "../domain";
import type { LiveCopier, LiveSettingsSeed, ModulePackageCatalog } from "../ports";
import type { SandboxAccess } from "./sandboxAccess";
import type { SandboxBuilds } from "./sandboxBuilds";
import { requireStartable, requireStart, requireUsableSlot } from "./sandboxStartRules";
import type { EndedRun, RunEnding } from "./sandboxRunEnding";
import { newRun, newSandbox, starterOf } from "./sandboxRunValues";
import type { SlotOccupation } from "./slotOccupation";

/** A run a lifecycle call inserted. */
export interface StartedRun {
  sandboxId: string;
  runId: string;
  state: SandboxRunState;
}

/** The use cases that insert a run; each sets the sandbox's build and use with it. */
export interface SandboxStarts {
  /**
   * A fresh run of the person's preview, made on their first start and reused with the new name and
   * starting data after; `replaceRunId` ends exactly that run in the slot first, and the preview's
   * own live run is replaced without it. Without `startingData`, the owner starts on a copy of live
   * where this installation can copy it, and everyone else on demo data.
   */
  start(
    ctx: SecurityContext,
    input: {
      name: string;
      slot: SandboxSlot;
      startingData?: StartingData;
      packageIds: readonly string[];
      replaceRunId?: string;
    },
  ): Promise<StartedRun>;
  /** A new run of a stored sandbox, with a new build when given; keeps its test data unless `rebase`. */
  startStored(
    ctx: SecurityContext,
    input: {
      sandboxId: string;
      packageIds?: readonly string[];
      /** Ends exactly this live run of the sandbox first. */
      replaceRunId?: string;
      /** Starts on live's current baseline, as a preview does that follows live. */
      rebase?: boolean;
    },
  ): Promise<StartedRun>;
  /** Replaces the sandbox's live run with one of a new build, keeping its database on the same baseline. */
  update(
    ctx: SecurityContext,
    input: { sandboxId: string; packageIds: readonly string[] },
  ): Promise<StartedRun>;
  /** Ends any live run and starts one on a fresh database; the name and build stay. */
  reset(ctx: SecurityContext, input: { sandboxId: string }): Promise<StartedRun>;
}

export interface StartsDependencies {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  jobs: JobQueue;
  clock: () => Date;
  logger: Logger;
  ending: RunEnding;
  access: SandboxAccess;
  builds: SandboxBuilds;
  packages: ModulePackageCatalog;
  migrationPlanSizeLimit?: number;
  occupation: SlotOccupation;
  /** The slots this installation serves; a start in another is refused. */
  composedSlots: readonly SandboxSlot[];
  slotSites: SlotSites;
  managedOrigin?: () => Promise<string | null>;
  exportLiveSettings?: () => Promise<LiveSettingsSeed>;
  copyLive?: LiveCopier;
}

export function createSandboxStarts(live: StartsDependencies): SandboxStarts {
  const { orm, transact, clock, ending, access, builds, occupation } = live;
  return {
    async start(ctx, { name, slot, packageIds, replaceRunId, ...input }) {
      const startingData =
        input.startingData ?? (ctx.user?.isOwner && live.copyLive ? "FULL_SNAPSHOT" : "DEMO_DATA");
      const { userId } = requireStart(ctx, { startingData });
      const requested = { startingData, build: { packages: packageIds } };
      requireStartable(live, requested);
      const sandboxName = parseSandboxName(name);
      await requireUsableSlot(live, slot);
      const preview = await sandboxRepository(orm).findPreview(userId);
      const previewRun = preview && (await sandboxRepository(orm).findLiveRun(preview.id));
      const taking = previewRun
        ? { slot, replaceRunId: replaceRunId ?? previewRun.id }
        : { slot, replaceRunId, restarting: preview?.id };
      const { run, reused } = await occupation
        .occupy(ctx, taking, async (tx) => {
          const runs = sandboxRepository(tx);
          const selected = await builds.resolve(tx, ctx, slot, packageIds);
          requireStartable(live, { startingData, build: selected.build });
          const stored = preview && (await runs.lock(preview.id));
          const start = { name: sandboxName, startingData };
          const sandbox =
            stored ??
            newSandbox({ ...start, slot, createdBy: userId, build: selected.build }, live);
          await (stored ? runs.setStart(stored.id, start) : runs.insert(sandbox));
          const run = newRun(sandbox, selected, starterOf(ctx, sandbox), clock());
          await startRunIn(live, tx, run, stored?.startingData === startingData);
          return { run, reused: Boolean(stored) };
        })
        .catch((error: unknown) => {
          if (!isUniqueViolation(error, ONE_PREVIEW_PER_PERSON)) throw error;
          throw new ApplicationError("CONFLICT", "Your preview is starting already. Try again.");
        });
      if (reused)
        live.logger.info({ sandboxId: run.sandboxId, runId: run.id }, "Sandbox preview reused");
      return startedOf(run);
    },

    async startStored(ctx, { sandboxId, packageIds, replaceRunId, rebase }) {
      // A restart with other packages changes the preview.
      const action = packageIds ? "UPDATE" : "RESTART";
      const sandbox = await access.requireSandbox(ctx, sandboxId, action);
      await requireUsableSlot(live, sandbox.slot);
      requireStartable(live, {
        startingData: sandbox.startingData,
        build: { packages: packageIds ?? sandbox.build.packages },
      });
      const slot = { slot: sandbox.slot, replaceRunId, restarting: sandboxId, rebase };
      const run = await occupation.occupy(ctx, slot, async (tx) => {
        // The build as it is under the lock, so a concurrent update is never undone.
        const runs = sandboxRepository(tx);
        const locked = await runs.find(sandboxId);
        if (!locked) throw notFound();
        const selected = packageIds
          ? await builds.resolve(tx, ctx, locked.slot, packageIds)
          : await builds.stored(tx, locked);
        requireStartable(live, { startingData: locked.startingData, build: selected.build });
        const next = newRun(locked, selected, starterOf(ctx, locked), clock());
        await startRunIn(live, tx, next, !rebase);
        return next;
      });
      if (!ctx.isSystem && !ctx.agentConnection)
        live.logger.info({ sandboxId, runId: run.id }, "Sandbox restarted by owner");
      return startedOf(run);
    },

    async update(ctx, { sandboxId, packageIds }) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "UPDATE");
      await requireUsableSlot(live, sandbox.slot);
      const acted = await sandboxRepository(orm).findLiveRun(sandboxId);
      const { ended, run } = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        const locked = await runs.lock(sandboxId);
        const current = locked && (await runs.findLiveRun(sandboxId));
        // The run the caller acted on, still live and still its own.
        if (!locked || !current || current.id !== acted?.id) throw notRunning();
        const selected = await builds.resolve(tx, ctx, sandbox.slot, packageIds);
        const run = newRun(sandbox, selected, starterOf(ctx, sandbox), clock());
        requireStartable(live, { startingData: locked.startingData, build: selected.build });
        const slotTaken = await ending.endIn(tx, { runId: current.id, reason: "SLOT_TAKEN" });
        await startRunIn(live, tx, run, true);
        return { ended: slotTaken, run };
      });
      ending.logEnded([ended]);
      return startedOf(run);
    },

    async reset(ctx, { sandboxId }) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "RESET");
      await requireUsableSlot(live, sandbox.slot);
      requireStartable(live, sandbox);
      const [tested] = await sandboxRepository(orm).findCurrentRuns([sandboxId]);
      let snapshot = {
        runFacts: resetRunFacts(sandbox, tested),
        selected: await builds.stored(orm, sandbox),
      };
      const changed = () =>
        new ApplicationError("CONFLICT", "The sandbox changed. Review it before resetting.");

      for (const canReinspect of [true, false]) {
        const inspection = await live.packages.inspectFreshBuild(orm, snapshot.selected.build, {
          migrationPlanSizeLimit: live.migrationPlanSizeLimit,
        });
        const result = await occupation.inserting(sandbox.slot, () =>
          transact(async (tx) => {
            const { runs, sandbox } = await lockStartable(live, tx, sandboxId);
            const [tested] = await runs.findCurrentRuns([sandboxId]);
            const current = tested?.endedAt === null ? tested : null;
            requireSandboxAction(ctx, sandbox, "RESET");
            const selected = await builds.stored(tx, sandbox);
            const differentBuild =
              buildDigest(selected.build) !== buildDigest(snapshot.selected.build);
            const runFacts = resetRunFacts(sandbox, tested);
            // An update can win the lock. Inspect its exact committed build outside the transaction.
            if (canReinspect && differentBuild && current)
              return { recheck: { runFacts, selected } };
            if (differentBuild || runFacts.some((fact, i) => fact !== snapshot.runFacts[i]))
              throw changed();
            requireWithinBudget(inspection);

            const next = newRun(sandbox, selected, starterOf(ctx, sandbox), clock());
            const ended =
              current && (await ending.endIn(tx, { runId: current.id, reason: "RESET" }));
            await startRunIn(live, tx, next, false);
            return { run: next, ended: ended ?? null };
          }),
        );
        if (result.recheck) {
          snapshot = result.recheck;
          continue;
        }
        ending.logEnded([result.ended]);
        return startedOf(result.run);
      }
      throw changed();
    },
  };
}

async function lockStartable(live: StartsDependencies, tx: Tx, sandboxId: string) {
  const runs = sandboxRepository(tx);
  const sandbox = await runs.lock(sandboxId);
  if (!sandbox) throw notFound();
  requireStartable(live, sandbox);
  return { runs, sandbox };
}

function requireWithinBudget(inspection: unknown) {
  if (inspection === "PLAN_TOO_LARGE" || inspection === "ARCHIVES_TOO_LARGE")
    throw new ApplicationError("CONFLICT", PACKAGE_BUDGET_GUIDANCE[inspection]);
}

function resetRunFacts(sandbox: StoredSandbox, run?: StoredSandboxRun) {
  return [
    run?.id,
    run?.endedAt?.getTime(),
    run?.credentialHash,
    run?.migrationWitness?.preparationGeneration,
    sandbox.preparedAt?.getTime(),
  ];
}

const sandboxNameSchema = z.object({ name: z.string().trim().min(1).max(100) });

/** A trimmed sandbox name; throws `INVALID_INPUT` on the `name` field when blank or too long. */
function parseSandboxName(name: string): string {
  const result = sandboxNameSchema.safeParse({ name });
  if (!result.success) throw invalidInput(fieldErrorsOf(result.error));
  return result.data.name;
}

function notFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
}

function notRunning(): ApplicationError {
  return new ApplicationError("CONFLICT", "This sandbox isn't running; use sandbox_start.");
}

/**
 * In the caller's transaction, under the sandbox's lock, replaces its live run with one of the same
 * build on a fresh copy of live. Returns the new run and the ended one, to log after commit.
 */
export async function restartOnLiveCopy(
  live: StartsDependencies,
  ctx: SecurityContext,
  tx: Tx,
  { sandbox, runId }: { sandbox: StoredSandbox; runId: string },
): Promise<{ run: StoredSandboxRun; ended: EndedRun | null }> {
  await sandboxRepository(tx).setStart(sandbox.id, {
    name: sandbox.name,
    startingData: "FULL_SNAPSHOT",
  });
  const selected = await live.builds.stored(tx, sandbox);
  const run = newRun(sandbox, selected, starterOf(ctx, sandbox), live.clock());
  const ended = await live.ending.endIn(tx, { runId, reason: "SLOT_TAKEN" });
  await startRunIn(live, tx, run, false);
  return { run, ended };
}

/**
 * Sets the sandbox's build and use, sets the run's starting database, inserts it and queues its
 * prepare. With `keepable`, the run keeps the previous run's database when it was prepared on the
 * same baseline.
 */
async function startRunIn(
  { jobs, clock, logger }: StartsDependencies,
  tx: Tx,
  run: StoredSandboxRun,
  keepable: boolean,
): Promise<void> {
  const runs = sandboxRepository(tx);
  const sandbox = await runs.find(run.sandboxId);
  const [previous] = await runs.findCurrentRuns([run.sandboxId]);
  run.startingDatabase = startingDatabaseOf(
    run,
    previous,
    keepable && Boolean(sandbox?.preparedAt),
  );
  // Committed with the new run, so a fresh prepare drops and recreates the database.
  if (run.startingDatabase !== "KEPT_DATABASE") await runs.clearPreparedAt(run.sandboxId);
  if (await runs.setBuild(run.sandboxId, run.build, run.buildDigest)) {
    logger.info({ sandboxId: run.sandboxId }, "Sandbox ready mark cleared");
  }
  await runs.touch(run.sandboxId, clock());
  await runs.insertRun(run);
  await jobs.send(tx, "sandboxes.prepareRun", { runId: run.id });
}

/** A run keeps a prepared database on its baseline, unless a migration it had applied changed. */
function startingDatabaseOf(
  run: StoredSandboxRun,
  previous: StoredSandboxRun | undefined,
  keepable: boolean,
): SandboxStartingDatabase {
  const migrationChanged = previous?.migrations?.releaseStep === "APPLIED_MIGRATION_DIFFERS";
  if (migrationChanged)
    return previous.startingDatabase === "KEPT_DATABASE"
      ? "FRESH_DATABASE_AFTER_CHANGED_MIGRATION"
      : "FRESH_DATABASE";
  return keepable && previous?.baseBuildDigest && previous.baseBuildDigest === run.baseBuildDigest
    ? "KEPT_DATABASE"
    : "FRESH_DATABASE";
}

function startedOf(run: StoredSandboxRun): StartedRun {
  return { sandboxId: run.sandboxId, runId: run.id, state: run.state };
}
