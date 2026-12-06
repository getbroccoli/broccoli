import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import type { Orm, Transact, Tx } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { sandboxRepository, type StoredSandbox } from "../db";
import {
  guidanceOf,
  requireSandboxAction,
  requireSandboxCaller,
  runOrigin,
  type RunMigrations,
  SANDBOX_DATABASE_SIZE_LIMIT,
  SANDBOX_NOT_FOUND,
  type SandboxEndReason,
  type SandboxRunState,
  signSandboxTicket,
} from "../domain";
import type {
  CandidateAdmission,
  ModulePackageCatalog,
  PrepareLauncher,
  SandboxDatabases,
} from "../ports";
import { createSandboxAccess, RUN_NOT_FOUND } from "./sandboxAccess";
import { type BuildPackageEntry, createSandboxBuilds, type SandboxBuilds } from "./sandboxBuilds";
import { createSandboxPreparation } from "./sandboxPreparation";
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
  build: { release: string; packages: BuildPackageEntry[] };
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
export interface SandboxService extends SandboxStarts, SandboxUpkeep {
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
  databases: SandboxDatabases;
  prepareLauncher: PrepareLauncher;
  /** The agent slot's run URL, `https://*.<parent>`; unset opens runs on the slot port. */
  runUrl?: string;
  /** The most a sandbox database may hold; tests pass a small one. */
  sizeLimit?: number;
  /** Asked before any build with module packages starts. */
  admission: CandidateAdmission;
  packages: ModulePackageCatalog;
  /** Now; tests pass their own. */
  clock?: () => Date;
}

export function createSandboxService(dependencies: SandboxServiceDependencies): SandboxService {
  const { orm, transact, secretBox, jobs, logger, databases, packages, runUrl } = dependencies;
  const clock = dependencies.clock ?? (() => new Date());
  const sizeLimit = dependencies.sizeLimit ?? SANDBOX_DATABASE_SIZE_LIMIT;
  const ending = createRunEnding({ transact, jobs, logger, clock });
  const preparation = createSandboxPreparation({
    transact,
    secretBox,
    databases,
    prepareLauncher: dependencies.prepareLauncher,
    logger,
    clock,
    endRun: ending.end,
    sizeLimit,
  });
  const access = createSandboxAccess(orm);
  const builds = createSandboxBuilds(dependencies);
  const occupation = createSlotOccupation({ orm, transact, ending, access });
  const live = { ...dependencies, clock, sizeLimit, ending, access, builds, occupation };

  return {
    ...createSandboxStarts(live),
    ...createSandboxUpkeep(live),

    async listPackages(ctx) {
      requireSandboxCaller(ctx);
      return packages.listNewest(orm, {
        viaAgentConnection: ctx.agentConnection?.id,
        limit: MAX_LISTED_PACKAGES,
      });
    },

    async stop(ctx, { sandboxId }) {
      await access.requireSandbox(ctx, sandboxId, "STOP");
      const runs = sandboxRepository(orm);
      if (ctx.agentConnection) await runs.touch(sandboxId, clock());
      const current = await runs.findLiveRun(sandboxId);
      if (!current) return;
      const ended = await transact(async (tx) => {
        await sandboxRepository(tx).lock(sandboxId);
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
      await runs.touch(sandboxId, clock());
      if (current?.state !== "READY") {
        throw new ApplicationError(
          "CONFLICT",
          "Start the sandbox and let it get ready before asking for review.",
        );
      }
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
      if (run?.state !== "READY" || run.slot !== "AGENT") {
        throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
      }
      const ticket = signSandboxTicket(
        { sandboxId, runId: run.id, userId: ctx.user.userId },
        readSandboxSecrets(secretBox, sandbox.secrets).sandboxKey,
        clock(),
      );
      return {
        url: `${runOrigin({ id: run.id, slot: run.slot }, await liveOrigin(), runUrl)}/sign-in#${ticket}`,
      };
    },

    async end(ctx, { runId, reason }) {
      await access.requireRun(ctx, runId, "STOP");
      await ending.end(runId, reason);
    },

    async readRun(ctx, runId, liveOrigin) {
      const run = await access.requireRun(ctx, runId, "READ_RUN");
      if (run.slot !== "AGENT") {
        throw new ApplicationError("NOT_FOUND", RUN_NOT_FOUND);
      }
      return {
        state: run.state,
        endReason: run.endReason,
        slotUrl: runOrigin({ id: run.id, slot: run.slot }, await liveOrigin(), runUrl),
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

/** The sandboxes as `status` shows them, in two reads for all of them. */
async function statusesOf(
  { orm, builds }: { orm: Orm; builds: SandboxBuilds },
  shown: readonly StoredSandbox[],
): Promise<SandboxStatus[]> {
  const runs = await sandboxRepository(orm).findCurrentRuns(shown.map(({ id }) => id));
  const entries = await builds.entriesOf(orm, [
    ...new Set(shown.flatMap(({ build }) => build.packages)),
  ]);
  return shown.map((sandbox) => {
    const run = runs.find(({ sandboxId }) => sandboxId === sandbox.id);
    return {
      sandboxId: sandbox.id,
      name: sandbox.name,
      lastUsedAt: sandbox.lastUsedAt,
      build: {
        release: sandbox.build.release,
        packages: sandbox.build.packages.map((digest) =>
          entries.find((entry) => entry.digest === digest)!,
        ),
      },
      buildDigest: sandbox.buildDigest,
      run: run
        ? {
            runId: run.id,
            state: run.state,
            endReason: run.endReason,
            startedAt: run.startedAt,
            endedAt: run.endedAt,
            migrations: run.migrations,
            guidance: guidanceOf(run.migrations),
          }
        : null,
    };
  });
}
