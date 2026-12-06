import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository } from "../db";
import {
  requireSandboxAction,
  requireSandboxCaller,
  runOrigin,
  type RunMigrations,
  SANDBOX_DATABASE_SIZE_LIMIT,
  SANDBOX_NOT_FOUND,
  SANDBOX_SLOTS,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  signSandboxTicket,
} from "../domain";
import type {
  CandidateAdmission,
  ModulePackageCatalog,
  LiveSettingsSeed,
  PrepareLauncher,
  SandboxDatabases,
  SlotReadouts,
} from "../ports";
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
import { createSandboxPreparation } from "./sandboxPreparation";
import { checkReadoutRun } from "./sandboxReadoutService";
import { createSandboxReviewService, type SandboxReviewService } from "./sandboxReviewService";
import { createSampleTicketIssuer } from "./sandboxSampleTicket";
import { createRunEnding } from "./sandboxRunEnding";
import { readSandboxSecrets } from "./sandboxSecrets";
import { createSandboxStarts, type SandboxStarts } from "./sandboxStarts";
import { createSandboxUpkeep, type SandboxUpkeep } from "./sandboxUpkeep";
import { createSlotOccupation } from "./slotOccupation";

/** A sandbox as `status` shows it; `run` is its newest run. */
export interface SandboxStatus {
  sandboxId: string;
  name: string;
  lastUsedAt: Date;
  build: { release: string; releaseIdentity?: string; packages: BuildPackageEntry[] };
  buildDigest: string;
  run: {
    runId: string;
    state: SandboxRunState;
    endReason: SandboxEndReason | null;
    startedAt: Date;
    endedAt: Date | null;
    /** Reported by the sandbox; display data only. */
    migrations: RunMigrations | null;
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
export interface SandboxService extends SandboxStarts, SandboxUpkeep, SandboxOverview {
  reviews: SandboxReviewService;
  /** The slots this installation serves. */
  composedSlots: readonly SandboxSlot[];
  /** The packages the caller may build with, newest first. */
  listPackages(ctx: SecurityContext): Promise<SandboxPackage[]>;
  /** Ends the live run, keeping the database; without one it does nothing. */
  stop(ctx: SecurityContext, input: { sandboxId: string }): Promise<void>;
  /** The sandboxes the caller may see, or the one named. */
  status(
    ctx: SecurityContext,
    input: { sandboxId?: string },
  ): Promise<{ sandboxes: SandboxStatus[] }>;
  /** In the caller's transaction: the ready run and the build to review, from live's rows only. */
  requestReview(
    ctx: SecurityContext,
    tx: Tx,
    input: { sandboxId: string },
  ): Promise<{
    runId: string;
    buildDigest: string;
    name: string;
    build: { release: string; packages: BuildPackageEntry[] };
  }>;
  /** A one-time sign-in link to the sandbox's ready run, as the caller. */
  openTicket(
    ctx: SecurityContext,
    input: { sandboxId: string },
    liveOrigin: () => Promise<string>,
  ): Promise<{ url: string }>;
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

/** Without the slots' runners given, both slots count as served and their runners as silent. */
const EVERY_SLOT: SlotRunners = { composed: SANDBOX_SLOTS, lastContactAt: () => null };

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
  exportLiveSettings?: () => Promise<LiveSettingsSeed>;
  /** Each slot's run URL, `https://*.<parent>`; a slot without one opens runs on its port. */
  runUrls?: Partial<Record<SandboxSlot, string>>;
  /** The slots whose runs share one site; tests leave it out for none. */
  sharedSiteSlots?: readonly SandboxSlot[];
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
}

export function createSandboxService(dependencies: SandboxServiceDependencies): SandboxService {
  const { orm, transact, secretBox, jobs, logger, packages } = dependencies;
  const runUrls = dependencies.runUrls ?? {};
  const sharedSiteSlots = dependencies.sharedSiteSlots ?? [];
  const runners = dependencies.runners ?? EVERY_SLOT;
  const clock = dependencies.clock ?? (() => new Date());
  const sizeLimit = dependencies.sizeLimit ?? SANDBOX_DATABASE_SIZE_LIMIT;
  const ending = createRunEnding({ transact, jobs, logger, clock });
  const preparation = createSandboxPreparation({ ...dependencies, clock, ending, sizeLimit });
  const access = createSandboxAccess(orm);
  const builds = createSandboxBuilds(dependencies);
  const occupation = createSlotOccupation({ orm, transact, ending, access });
  const listPackages = async (ctx: SecurityContext) => {
    requireSandboxCaller(ctx);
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
    runUrls,
    sharedSiteSlots,
    runners,
    composedSlots: runners.composed,
    listPackages,
  };
  const sampleTicket = createSampleTicketIssuer({ orm, access, secretBox, clock });

  return {
    ...createSandboxStarts(live),
    ...createSandboxUpkeep(live),
    ...createSandboxOverview(live),
    composedSlots: runners.composed,
    reviews: createSandboxReviewService({ ...dependencies, runUrls, clock }),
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
      const createdVia = ctx.agentConnection?.id;
      const shown = await runs.listSandboxes({ createdVia, sandboxId });
      if (sandboxId !== undefined && shown.length === 0) throw notFound();
      if (sandboxId !== undefined && createdVia) await runs.touch(sandboxId, clock());
      return { sandboxes: await statusesOf(live, shown) };
    },

    async requestReview(ctx, tx, { sandboxId }) {
      requireSandboxCaller(ctx);
      const runs = sandboxRepository(tx);
      const sandbox = await runs.lock(sandboxId);
      if (!sandbox) throw notFound();
      const current = await runs.findLiveRun(sandboxId);
      requireSandboxAction(ctx, await access.ownershipOf(tx, sandbox, current), "REQUEST_REVIEW");
      if (current?.state !== "READY") {
        throw new ApplicationError(
          "CONFLICT",
          "Start the sandbox and let it get ready before asking for review.",
        );
      }
      if (!runBuildMatchesImage(current.build, dependencies.releaseIdentity)) {
        throw new ApplicationError("CONFLICT", RUN_IMAGE_CHANGED);
      }
      await runs.touch(sandboxId, clock());
      return {
        runId: current.id,
        buildDigest: current.buildDigest,
        name: sandbox.name,
        build: {
          release: current.build.release,
          packages: await builds.entriesOf(tx, current.build.packages),
        },
      };
    },

    async openTicket(ctx, { sandboxId }, liveOrigin) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "OPEN");
      if (!ctx.user) {
        throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
      }
      const runs = sandboxRepository(orm);
      if (ctx.agentConnection) await runs.touch(sandboxId, clock());
      const run = await runs.findLiveRun(sandboxId);
      if (run?.state !== "READY") {
        throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
      }
      if (!runBuildMatchesImage(run.build, dependencies.releaseIdentity)) {
        throw new ApplicationError("CONFLICT", RUN_IMAGE_CHANGED);
      }
      const ticket = signSandboxTicket(
        { sandboxId, runId: run.id, userId: ctx.user.userId },
        readSandboxSecrets(secretBox, sandbox.secrets).sandboxKey,
        clock(),
      );
      return ticketUrl(ticket, run, await liveOrigin(), runUrls[run.slot]);
    },

    sampleTicket,
    async openSampleTicket(ctx, input, liveOrigin) {
      const { ticket, runId } = await sampleTicket(ctx, input);
      const run = { id: runId, slot: "AGENT" } as const;
      const link = ticketUrl(ticket, run, await liveOrigin(), runUrls.AGENT);
      await checkReadoutRun(orm, runId);
      return link;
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
        slotUrl: runOrigin({ id: run.id, slot: run.slot }, await liveOrigin(), runUrls[run.slot]),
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

function ticketUrl(
  ticket: string,
  run: { id: string; slot: SandboxSlot },
  liveOrigin: string,
  runUrl: string | undefined,
) {
  const origin = runOrigin(run, liveOrigin, runUrl);
  return { url: `${origin}/sign-in#${ticket}` };
}

function notFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
}
