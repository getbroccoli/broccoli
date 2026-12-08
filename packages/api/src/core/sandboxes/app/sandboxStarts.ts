import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApplicationError, fieldErrorsOf, invalidInput } from "@broccoli/sdk";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import { requireAgentWriteScope, type SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository, type StoredSandbox, type StoredSandboxRun } from "../db";
import {
  buildDigest,
  configuredSlotUrl,
  isPeopleSlot,
  PACKAGE_BUDGET_GUIDANCE,
  requireSandboxAction,
  SANDBOX_NOT_FOUND,
  slotLabel,
  type SandboxRunState,
  type SandboxSlot,
  type SlotSites,
  type StartingData,
} from "../domain";
import type { ModulePackageCatalog } from "../ports";
import type { SandboxAccess } from "./sandboxAccess";
import type { SandboxBuilds, SelectedBuild } from "./sandboxBuilds";
import { requireReusableSandbox } from "./sandboxMigrationWitness";
import type { RunEnding } from "./sandboxRunEnding";
import { randomSecret, sealSandboxSecrets } from "./sandboxSecrets";
import type { SlotOccupation } from "./slotOccupation";

/** A run a lifecycle call inserted. */
export interface StartedRun {
  sandboxId: string;
  runId: string;
  state: SandboxRunState;
}

/** The use cases that insert a run; each sets the sandbox's build and use with it. */
export interface SandboxStarts {
  /** A new sandbox and its first run; `replaceRunId` ends exactly that run in the slot first. */
  start(
    ctx: SecurityContext,
    input: {
      name: string;
      slot: SandboxSlot;
      startingData: StartingData;
      packageIds: readonly string[];
      replaceRunId?: string;
    },
  ): Promise<StartedRun>;
  /** A new run of a stored sandbox on its prepared database, with a new build when given. */
  startStored(
    ctx: SecurityContext,
    input: { sandboxId: string; packageIds?: readonly string[]; replaceRunId?: string },
  ): Promise<StartedRun>;
  /** Replaces the sandbox's live run with one of a new build, keeping its database. */
  update(
    ctx: SecurityContext,
    input: { sandboxId: string; packageIds: readonly string[] },
  ): Promise<StartedRun>;
  /** Ends any live run and starts one on a fresh database; the name and build stay. */
  reset(ctx: SecurityContext, input: { sandboxId: string }): Promise<StartedRun>;
}

interface StartsDependencies {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  jobs: JobQueue;
  clock: () => Date;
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
}

export function createSandboxStarts(live: StartsDependencies): SandboxStarts {
  const { orm, transact, secretBox, jobs, clock, ending, access, builds, occupation } = live;
  return {
    async start(ctx, { name, slot, startingData, packageIds, replaceRunId }) {
      const { userId, agentConnectionId } = requireStart(ctx, { slot, startingData });
      const sandboxName = parseSandboxName(name);
      await requireUsableSlot(live, slot);
      const { run } = await occupation.occupy(ctx, { slot, replaceRunId }, async (tx) => {
        const selected = await builds.resolve(tx, ctx, slot, packageIds);
        const rows = newSandbox(
          { name: sandboxName, slot, startingData, selected, userId, agentConnectionId },
          {
            secrets: sealSandboxSecrets(secretBox, {
              databasePassword: randomSecret(),
              sandboxKey: randomSecret(),
            }),
            now: clock(),
          },
        );
        await sandboxRepository(tx).insert(rows.sandbox, rows.run);
        await jobs.send(tx, "sandboxes.prepareRun", { runId: rows.run.id });
        return rows;
      });
      return startedOf(run);
    },

    async startStored(ctx, { sandboxId, packageIds, replaceRunId }) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "RESTART");
      await requireUsableSlot(live, sandbox.slot);
      const slot = { slot: sandbox.slot, replaceRunId, restarting: sandboxId };
      const run = await occupation.occupy(ctx, slot, async (tx, previous) => {
        // The build as it is under the lock, so a concurrent update is never undone.
        const runs = sandboxRepository(tx);
        const locked = await runs.find(sandboxId);
        if (!locked) throw notFound();
        const selected = packageIds
          ? await builds.resolve(tx, ctx, locked.slot, packageIds)
          : await builds.stored(locked.slot, locked.build, previous);
        const next = newRun(locked, selected, starterOf(ctx, locked), clock());
        await startRunIn(live, tx, next);
        return next;
      });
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
        if (!locked || current?.id !== acted?.id) throw notRunning();
        requireReusableSandbox(locked, current ?? (await runs.findCurrentRuns([sandboxId]))[0]);
        if (!current) throw notRunning();
        const selected = await builds.resolve(tx, ctx, sandbox.slot, packageIds);
        const run = newRun(sandbox, selected, starterOf(ctx, sandbox), clock());
        const slotTaken = await ending.endIn(tx, { runId: current.id, reason: "SLOT_TAKEN" });
        await startRunIn(live, tx, run);
        return { ended: slotTaken, run };
      });
      ending.logEnded([ended]);
      return startedOf(run);
    },

    async reset(ctx, { sandboxId }) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "RESET");
      const { slot } = sandbox;
      await requireUsableSlot(live, slot);
      const [tested] = await sandboxRepository(orm).findCurrentRuns([sandboxId]);
      let snapshot = {
        runFacts: resetRunFacts(sandbox, tested),
        selected: await builds.stored(slot, sandbox.build, tested),
      };
      const changed = () =>
        new ApplicationError("CONFLICT", "The sandbox changed. Review it before resetting.");

      for (const canReinspect of [true, false]) {
        const inspection = await live.packages.inspectFreshBuild(orm, snapshot.selected.build, {
          migrationPlanSizeLimit: live.migrationPlanSizeLimit,
        });
        const result = await occupation.inserting(slot, () =>
          transact(async (tx) => {
            const runs = sandboxRepository(tx);
            const sandbox = await runs.lock(sandboxId);
            if (!sandbox) throw notFound();
            const [tested] = await runs.findCurrentRuns([sandboxId]);
            const current = tested?.endedAt === null ? tested : null;
            requireSandboxAction(ctx, await access.ownershipOf(tx, sandbox, current), "RESET");
            const selected = await builds.stored(sandbox.slot, sandbox.build, tested);
            const differentBuild =
              buildDigest(selected.build) !== buildDigest(snapshot.selected.build);
            const runFacts = resetRunFacts(sandbox, tested);
            // An update can win the lock. Inspect its exact committed build outside the transaction.
            if (canReinspect && differentBuild && current)
              return { recheck: { runFacts, selected } };
            if (differentBuild || runFacts.some((fact, i) => fact !== snapshot.runFacts[i]))
              throw changed();
            if (inspection === "PLAN_TOO_LARGE" || inspection === "ARCHIVES_TOO_LARGE")
              throw new ApplicationError("CONFLICT", PACKAGE_BUDGET_GUIDANCE[inspection]);

            const next = newRun(sandbox, selected, starterOf(ctx, sandbox), clock());
            const ended =
              current && (await ending.endIn(tx, { runId: current.id, reason: "RESET" }));
            // Committed with the new run, so its prepare drops and recreates the database.
            await runs.clearPreparedAt(sandboxId);
            await startRunIn(live, tx, next);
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

/** Refuses an unusable slot before the operation can reserve, replace or prepare a run. */
async function requireUsableSlot(
  { composedSlots, slotSites, managedOrigin }: StartsDependencies,
  slot: SandboxSlot,
): Promise<void> {
  if (!composedSlots.includes(slot)) {
    throw new ApplicationError("UNAVAILABLE", `This installation has no ${slotLabel(slot)} slot.`);
  }
  const site = slotSites[slot];
  if (!site || !("fixedOrigin" in site)) return;
  const origin = await managedOrigin?.();
  if (!origin)
    throw new ApplicationError(
      "UNAVAILABLE",
      "The live instance hasn't been assigned an origin yet.",
    );
  configuredSlotUrl(slot, origin, slotSites);
}

/** People start in people slots. Agents with write scope start in the agent slot. */
function requireStart(
  ctx: SecurityContext,
  { slot, startingData }: { slot: SandboxSlot; startingData: StartingData },
): { userId: string; agentConnectionId: string | null } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (!ctx.user) {
    throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
  }
  if (isPeopleSlot(slot) && ctx.agentConnection) {
    throw new ApplicationError(
      "FORBIDDEN",
      `Only people can start a sandbox in the ${slotLabel(slot)} slot.`,
    );
  }
  if (slot === "AGENT" && !ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only an agent can start a sandbox in the agent slot.");
  }
  requireAgentWriteScope(ctx);
  if (startingData !== "DEMO_DATA") {
    throw new ApplicationError("UNAVAILABLE", "Only demo data is available as starting data.");
  }
  return { userId: ctx.user.userId, agentConnectionId: ctx.agentConnection?.id ?? null };
}

/** Sets the sandbox's build and use, inserts the run and queues its prepare. */
async function startRunIn(
  { jobs, clock }: StartsDependencies,
  tx: Tx,
  run: StoredSandboxRun,
): Promise<void> {
  const runs = sandboxRepository(tx);
  await runs.setBuild(run.sandboxId, run.build, run.buildDigest);
  await runs.touch(run.sandboxId, clock());
  await runs.insertRun(run);
  await jobs.send(tx, "sandboxes.prepareRun", { runId: run.id });
}

function startedOf(run: StoredSandboxRun): StartedRun {
  return { sandboxId: run.sandboxId, runId: run.id, state: run.state };
}

/** Who starts a run: the caller's user, and their agent connection when an agent calls. */
interface RunStarter {
  startedBy: string;
  viaAgentConnection: string | null;
}

function starterOf(ctx: SecurityContext, sandbox: StoredSandbox): RunStarter {
  return {
    startedBy: ctx.user?.userId ?? sandbox.createdBy,
    viaAgentConnection: ctx.agentConnection?.id ?? null,
  };
}

/** A new run of the sandbox with `build`, waiting for prepare. */
function newRun(
  sandbox: StoredSandbox,
  { build, baseline }: SelectedBuild,
  { startedBy, viaAgentConnection }: RunStarter,
  now: Date,
): StoredSandboxRun {
  return {
    id: randomUUID(),
    sandboxId: sandbox.id,
    slot: sandbox.slot,
    startedBy,
    viaAgentConnection,
    build,
    buildDigest: buildDigest(build),
    ...baseline,
    attestedReleaseIdentity: null,
    migrationWitness: null,
    state: "PREPARING",
    credentialHash: null,
    migrations: null,
    startedAt: now,
    endedAt: null,
    endReason: null,
  };
}

/** A new sandbox with `build`, and its first run, waiting for prepare. */
function newSandbox(
  input: {
    name: string;
    slot: SandboxSlot;
    startingData: StartingData;
    selected: SelectedBuild;
    userId: string;
    agentConnectionId: string | null;
  },
  { secrets, now }: { secrets: string; now: Date },
): { sandbox: StoredSandbox; run: StoredSandboxRun } {
  const sandbox: StoredSandbox = {
    id: randomUUID(),
    name: input.name,
    createdBy: input.userId,
    slot: input.slot,
    build: input.selected.build,
    buildDigest: buildDigest(input.selected.build),
    startingData: input.startingData,
    secrets,
    preparedAt: null,
    lastUsedAt: now,
  };
  const starter = { startedBy: input.userId, viaAgentConnection: input.agentConnectionId };
  return { sandbox, run: newRun(sandbox, input.selected, starter, now) };
}
