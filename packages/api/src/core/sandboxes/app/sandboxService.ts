import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { JobQueue } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  type PublishOutcome,
  requireSandboxAction,
  requireSandboxCaller,
  runOrigin,
  type RunMigrations,
  SANDBOX_DATABASE_SIZE_LIMIT,
  SANDBOX_NOT_FOUND,
  SANDBOX_SLOTS,
  sandboxesShownTo,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxStartingDatabase,
  type SandboxSlot,
  type StartingData,
  type SlotSites,
} from "../domain";
import { originServing } from "../helpers";
import type {
  CandidateAdmission,
  LiveCopier,
  ModulePackageCatalog,
  LiveSettingsSeed,
  PrepareLauncher,
  SandboxDatabases,
  SlotReadouts,
} from "../ports";
import { changedVersionOf } from "./changedVersion";
import { createSandboxAccess } from "./sandboxAccess";
import {
  createSandboxOverview,
  type SandboxOverview,
  type SlotRunners,
  statusesOf,
} from "./sandboxOverview";
import {
  type BuildPackageEntry,
  createSandboxBuilds,
  RUN_IMAGE_CHANGED,
  runBuildMatchesImage,
} from "./sandboxBuilds";
import { createSandboxFollowLive, type SandboxFollowLive } from "./sandboxFollowLive";
import { createSandboxPreparation } from "./sandboxPreparation";
import { createRunEnding, type EndedRun } from "./sandboxRunEnding";
import { createSandboxReviewService, type SandboxReviewService } from "./sandboxReviewService";
import { copyRefusal } from "./sandboxLiveCopyPreparation";
import { createSandboxStarts, restartOnLiveCopy, type SandboxStarts } from "./sandboxStarts";
import { createSandboxTickets } from "./sandboxTickets";
import { createSandboxUpkeep, type SandboxUpkeep } from "./sandboxUpkeep";
import { createSlotOccupation } from "./slotOccupation";

/** What became of the newest attempt to publish a preview's version, for its agent. */
export interface LastPublish {
  outcome: PublishOutcome;
  module: string;
  version: string;
  buildDigest: string;
  failure: string | null;
  failedMigration: { moduleId: string | null; migrations: string[] } | null;
  refusal: string | null;
  requestedAt: Date | null;
}

/** A sandbox as `status` shows it; `run` is its newest run. */
export interface SandboxStatus {
  sandboxId: string;
  name: string;
  startingData: StartingData;
  lastUsedAt: Date;
  build: { release: string; releaseIdentity?: string; packages: BuildPackageEntry[] };
  buildDigest: string;
  /** The build digest the agent marked ready; null until it does, and after a new build. */
  readyDigest: string | null;
  /** The newest attempt to publish this preview's version; null before any. */
  lastPublish: LastPublish | null;
  run: {
    runId: string;
    state: SandboxRunState;
    endReason: SandboxEndReason | null;
    startedAt: Date;
    endedAt: Date | null;
    /** Reported by the sandbox; display data only. */
    migrations: RunMigrations | null;
    /** Whether the run kept the previous version's test data. */
    startingDatabase: SandboxStartingDatabase;
    guidance: string | null;
  } | null;
}

/** A stored module package a caller may build with. */
export interface SandboxPackage extends BuildPackageEntry {
  packageId: string;
  submittedBy: { userId: string; displayName: string };
  viaAgentConnection: string;
  submittedAt: Date;
}

/**
 * Live's side of sandboxes: their lifecycle, from start to delete, and the jobs that prepare,
 * stop and remove them. Each use case checks its caller's authority over the sandbox itself.
 */
export interface SandboxService
  extends SandboxStarts, SandboxUpkeep, SandboxFollowLive, SandboxOverview {
  reviews: SandboxReviewService;
  /** The slots this installation serves. */
  composedSlots: readonly SandboxSlot[];
  /** Whether an agent may upload module packages now: never in a sandbox, nor while its slot shares live's site. */
  acceptsPackageUploads(): Promise<boolean>;
  /** The packages the caller may build with, newest first. */
  listPackages(ctx: SecurityContext): Promise<SandboxPackage[]>;
  /** Ends the live run, keeping the database; without one it does nothing. */
  stop(ctx: SecurityContext, input: { sandboxId: string }): Promise<void>;
  /** The sandboxes the caller may see, or the one named. */
  status(
    ctx: SecurityContext,
    input: { sandboxId?: string },
  ): Promise<{ sandboxes: SandboxStatus[] }>;
  /**
   * In the caller's transaction: marks the ready run's build ready, with the agent's note on what it
   * adds, and returns it with the build to review, from live's rows only.
   */
  requestReview(
    ctx: SecurityContext,
    tx: Tx,
    input: { sandboxId: string; note?: string },
  ): Promise<{
    runId: string;
    buildDigest: string;
    name: string;
    build: { release: string; packages: BuildPackageEntry[] };
    /** The version and module the build changes live to, when it changes exactly one module. */
    change: { module: string; version: string } | null;
    /** The preview's restart on a copy of live, when the review made one, with the run it ended. */
    restart: { ended: EndedRun | null } | null;
  }>;
  /** A one-time sign-in link to the sandbox's ready run as the caller; null while its origin is not serving yet. */
  openTicket(
    ctx: SecurityContext,
    input: { sandboxId: string },
    liveOrigin: () => Promise<string>,
  ): Promise<{ url: string | null }>;
  /** Signs a sample-person ticket for the caller's exact ready agent run. */
  sampleTicket: (
    ctx: SecurityContext,
    input: { runId: string; personName: string },
    checkDeadline?: () => void,
  ) => Promise<{ runId: string; ticket: string }>;
  /** The sample ticket as a one-time browser link on the run's origin. */
  openSampleTicket(
    ctx: SecurityContext,
    input: { runId: string; personName: string },
    liveOrigin: () => Promise<string>,
  ): Promise<{ url: string }>;
  /** Ends the run unless it has ended; ending an ended run does nothing. */
  end(ctx: SecurityContext, input: { runId: string; reason: SandboxEndReason }): Promise<void>;
  readRun(
    ctx: SecurityContext,
    runId: string,
    liveOrigin: () => Promise<string>,
  ): Promise<{ state: SandboxRunState; endReason: SandboxEndReason | null; slotUrl: string }>;
  /** Job `sandboxes.prepareRun`; system context only. */
  prepareRun(ctx: SecurityContext, runId: string): Promise<void>;
  /** Job `sandboxes.endLogin`; system context only. */
  endLogin(ctx: SecurityContext, sandboxId: string): Promise<void>;
}

/** Without the slots' runners given, the agent slot counts as served and its runner as silent. */
const DEFAULT_RUNNERS: SlotRunners = {
  composed: SANDBOX_SLOTS,
  lastContactAt: () => null,
};

/** More packages than an agent uploads while building one module. */
const MAX_LISTED_PACKAGES = 100;

/** What the service needs from live. */
interface SandboxServiceDependencies {
  orm: Orm;
  transact: Transact;
  secretBox: SecretBox;
  jobs: JobQueue;
  logger: Logger;
  /** Live's release, which every new sandbox runs. */
  release: string;
  releaseIdentity?: string;
  databases: SandboxDatabases;
  prepareLauncher: PrepareLauncher;
  slotSites?: SlotSites;
  managedOrigin?: () => Promise<string | null>;
  exportLiveSettings?: () => Promise<LiveSettingsSeed>;
  /** Copies live's database into a preview's; absent where an installation cannot. */
  copyLive?: LiveCopier;
  /** The slots this installation serves and their runners' last contact; tests leave it out for both slots. */
  runners?: SlotRunners;
  /** The most a sandbox database may hold; tests pass a small one. */
  sizeLimit?: number;
  /** Asked before any build with module packages starts. */
  admission: CandidateAdmission;
  packages: ModulePackageCatalog;
  /** The runners' readout transports, for a review's bounded people list. */
  readouts?: SlotReadouts;
  /** A smaller handoff budget for small test fixtures. */
  migrationPlanSizeLimit?: number;
  /** Now; tests pass their own. */
  clock?: () => Date;
  /** Whether a ready run's origin answers; defaults to its readiness probe. */
  runServing?: (origin: string) => Promise<boolean>;
}

export function createSandboxService(dependencies: SandboxServiceDependencies): SandboxService {
  const { orm, transact, jobs, logger, packages, admission } = dependencies;
  const slotSites = dependencies.slotSites ?? {};
  const runServing = dependencies.runServing ?? originServing;
  const runners = dependencies.runners ?? DEFAULT_RUNNERS;
  const clock = dependencies.clock ?? (() => new Date());
  const sizeLimit = dependencies.sizeLimit ?? SANDBOX_DATABASE_SIZE_LIMIT;
  const ending = createRunEnding({ transact, jobs, logger, clock });
  const access = createSandboxAccess(orm);
  const builds = createSandboxBuilds(dependencies);
  const occupation = createSlotOccupation({ orm, transact, ending, access });
  const listPackages = async (ctx: SecurityContext) => {
    requireSandboxCaller(ctx);
    if (admission.packageUploads === false) return [];
    return packages.listNewest(orm, {
      viaAgentConnection: ctx.agentConnection?.id,
      limit: MAX_LISTED_PACKAGES,
    });
  };
  const live = {
    ...dependencies,
    clock,
    sizeLimit,
    ending,
    access,
    builds,
    occupation,
    slotSites,
    runners,
    composedSlots: runners.composed,
    listPackages,
  };
  const preparation = createSandboxPreparation(live);
  const starts = createSandboxStarts(live);

  return {
    ...starts,
    ...createSandboxTickets({ ...live, runServing }),
    ...createSandboxUpkeep(live),
    ...createSandboxFollowLive({ ...live, starts }),
    ...createSandboxOverview(live),
    composedSlots: runners.composed,
    acceptsPackageUploads: async () =>
      admission.packageUploads !== false && (await builds.apartFromLive("AGENT")),
    reviews: createSandboxReviewService({ ...dependencies, runServing, slotSites, clock }),
    listPackages,

    async stop(ctx, { sandboxId }) {
      await access.requireSandbox(ctx, sandboxId, "STOP");
      if (ctx.agentConnection) await sandboxRepository(orm).touch(sandboxId, clock());
      const ended = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        await runs.lock(sandboxId);
        // Read under the lock, so a run an update just started is the one that ends.
        const current = await runs.findLiveRun(sandboxId);
        if (!current) return null;
        return ending.endIn(tx, { runId: current.id, reason: "STOPPED_BY_PERSON" });
      });
      ending.logEnded([ended]);
    },

    async status(ctx, { sandboxId }) {
      requireSandboxCaller(ctx);
      const runs = sandboxRepository(orm);
      const shown = await runs.listSandboxes({ ...sandboxesShownTo(ctx), sandboxId });
      if (sandboxId !== undefined && shown.length === 0) throw notFound();
      if (sandboxId !== undefined && ctx.agentConnection) await runs.touch(sandboxId, clock());
      return { sandboxes: await statusesOf(live, shown) };
    },

    async requestReview(ctx, tx, { sandboxId, note }) {
      requireSandboxCaller(ctx);
      const runs = sandboxRepository(tx);
      const sandbox = await runs.lock(sandboxId);
      if (!sandbox) throw notFound();
      const current = await runs.findLiveRun(sandboxId);
      requireSandboxAction(ctx, sandbox, "REQUEST_REVIEW");
      if (current?.state !== "READY") {
        throw new ApplicationError(
          "CONFLICT",
          "Start the sandbox and let it get ready before asking for review.",
        );
      }
      if (!runBuildMatchesImage(current.build, dependencies.releaseIdentity)) {
        throw new ApplicationError("CONFLICT", RUN_IMAGE_CHANGED);
      }
      // The owner reviews on their own data, where this installation can copy it.
      const restart =
        sandbox.startingData !== "FULL_SNAPSHOT" &&
        (await copyRefusal(dependencies, tx, sandbox.createdBy)) === null
          ? await restartOnLiveCopy(live, ctx, tx, { sandbox, runId: current.id })
          : null;
      const reviewed = restart?.run ?? current;
      const now = clock();
      await runs.touch(sandboxId, now);
      // After the restart, so the mark names the build of the run the owner opens.
      await runs.setReady(sandboxId, {
        readyDigest: reviewed.buildDigest,
        readyNote: note ?? null,
        readyAt: now,
      });
      const entries = await builds.entriesOf(tx, current.build.packages);
      const change = await changedVersionOf(tx, dependencies, packages, current.build);
      return {
        runId: reviewed.id,
        restart: restart && { ended: restart.ended },
        buildDigest: reviewed.buildDigest,
        name: sandbox.name,
        build: {
          release: current.build.release,
          packages: entries,
        },
        change,
      };
    },

    async end(ctx, { runId, reason }) {
      await access.requireRun(ctx, runId, "STOP");
      await ending.end(runId, reason);
    },

    async readRun(ctx, runId, liveOrigin) {
      const { run } = await access.requireRun(ctx, runId, "READ_RUN");
      return {
        state: run.state,
        endReason: run.endReason,
        slotUrl: runOrigin(run, await liveOrigin(), slotSites),
      };
    },

    prepareRun: async (ctx, runId) => {
      ctx.requireSystem();
      await preparation.prepareRun(runId);
    },

    endLogin: async (ctx, sandboxId) => {
      ctx.requireSystem();
      await preparation.endLogin(sandboxId);
    },
  };
}

function notFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
}
