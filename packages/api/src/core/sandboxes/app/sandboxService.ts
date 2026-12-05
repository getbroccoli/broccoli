import { randomUUID } from "node:crypto";
import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import { isUniqueViolation, type Orm, type Transact } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import { requireAgentWriteScope, type SecurityContext } from "@broccoli/sdk/security";

import {
  ONE_LIVE_RUN_PER_SLOT,
  sandboxRepository,
  type StoredSandbox,
  type StoredSandboxRun,
} from "../db";
import {
  buildDigest,
  runOrigin,
  SANDBOX_DATABASE_SIZE_LIMIT,
  SANDBOX_SLOTS,
  type SandboxBuild,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  signSandboxTicket,
  type StartingData,
} from "../domain";
import type { PrepareLauncher, SandboxDatabases } from "../ports";
import { createSandboxPreparation } from "./sandboxPreparation";
import { createRunEnding } from "./sandboxRunEnding";
import { randomSecret, readSandboxSecrets, sealSandboxSecrets } from "./sandboxSecrets";

/** Live's side of sandboxes: starting, opening and ending runs, and preparing their databases. */
export interface SandboxService {
  start(
    ctx: SecurityContext,
    input: { name: string; slot: SandboxSlot; startingData: StartingData },
  ): Promise<{ sandboxId: string; runId: string }>;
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
  /** Job `sandboxes.checkSizes`: ends each released run whose database is above the limit; system only. */
  checkSizes(ctx: SecurityContext): Promise<void>;
}

export function createSandboxService({
  orm,
  transact,
  secretBox,
  jobs,
  logger,
  release,
  databases,
  prepareLauncher,
  runUrl,
  sizeLimit = SANDBOX_DATABASE_SIZE_LIMIT,
  clock = () => new Date(),
}: {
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
  /** Now; tests pass their own. */
  clock?: () => Date;
}): SandboxService {
  const endRun = createRunEnding({ transact, jobs, logger, clock });
  const preparation = createSandboxPreparation({
    transact,
    secretBox,
    databases,
    prepareLauncher,
    logger,
    clock,
    endRun,
    sizeLimit,
  });

  return {
    async start(ctx, { name, slot, startingData }) {
      const { userId, agentConnectionId } = requireAgentStart(ctx, { slot, startingData });
      const rows = newSandbox(
        { name, slot, startingData, release, userId, agentConnectionId },
        {
          secrets: sealSandboxSecrets(secretBox, {
            databasePassword: randomSecret(),
            sandboxKey: randomSecret(),
          }),
          now: clock(),
        },
      );
      try {
        await transact(async (tx) => {
          await sandboxRepository(tx).insert(rows.sandbox, rows.run);
          await jobs.send(tx, "sandboxes.prepareRun", { runId: rows.run.id });
        });
      } catch (error) {
        if (isUniqueViolation(error, ONE_LIVE_RUN_PER_SLOT)) {
          throw new ApplicationError("CONFLICT", "The agent slot is busy; stop its sandbox first.");
        }
        throw error;
      }
      return { sandboxId: rows.sandbox.id, runId: rows.run.id };
    },

    async openTicket(ctx, { sandboxId }, liveOrigin) {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      if (!ctx.user) {
        throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
      }
      const sandboxesRead = sandboxRepository(orm);
      const run = await sandboxesRead.findLiveRun(sandboxId);
      const sandbox = await sandboxesRead.find(sandboxId);
      if (run?.state !== "READY" || run.slot !== "AGENT" || !sandbox) {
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

    end: async (ctx, { runId, reason }) => {
      ctx.require("DEVELOP_MODULES");
      await endRun(runId, reason);
    },

    async readRun(ctx, runId, liveOrigin) {
      // The owner only holds the operation, and only the owner starts runs so far.
      ctx.require("DEVELOP_MODULES");
      const run = await sandboxRepository(orm).findRun(runId);
      if (!run || run.slot !== "AGENT") {
        throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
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

    async checkSizes(ctx) {
      ctx.requireSystem();
      const runs = sandboxRepository(orm);
      for (const slot of SANDBOX_SLOTS) {
        const run = await runs.findSlotRun(slot);
        // A preparing run's database is being built; prepare checks it.
        if (!run || run.state === "PREPARING") continue;
        const sizeBytes = await databases.sizeBytes(run.sandboxId);
        if (sizeBytes !== null && sizeBytes > sizeLimit) {
          logger.warn(
            { runId: run.id, sandboxId: run.sandboxId, sizeBytes, limitBytes: sizeLimit },
            "Sandbox database above its size limit",
          );
          await endRun(run.id, "FAILED", ["RELEASING", "READY"]);
        }
      }
    },
  };
}

/** The refusals of a start, in order; the starting user and their agent connection when it may start. */
function requireAgentStart(
  ctx: SecurityContext,
  { slot, startingData }: { slot: SandboxSlot; startingData: StartingData },
): { userId: string; agentConnectionId: string } {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (slot === "PEOPLE") {
    throw new ApplicationError("UNAVAILABLE", "The people slot isn't available yet.");
  }
  if (!ctx.user || !ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "Only an agent can start a sandbox in the agent slot.");
  }
  requireAgentWriteScope(ctx);
  if (startingData !== "DEMO_DATA") {
    throw new ApplicationError("UNAVAILABLE", "Only demo data is available as starting data.");
  }
  return { userId: ctx.user.userId, agentConnectionId: ctx.agentConnection.id };
}

/** A new sandbox on live's release, and its first run, waiting for prepare. */
function newSandbox(
  input: {
    name: string;
    slot: SandboxSlot;
    startingData: StartingData;
    release: string;
    userId: string;
    agentConnectionId: string;
  },
  { secrets, now }: { secrets: string; now: Date },
): { sandbox: StoredSandbox; run: StoredSandboxRun } {
  const build: SandboxBuild = { release: input.release, packages: [] };
  const digest = buildDigest(build);
  const sandboxId = randomUUID();
  return {
    sandbox: {
      id: sandboxId,
      name: input.name,
      createdBy: input.userId,
      slot: input.slot,
      build,
      buildDigest: digest,
      startingData: input.startingData,
      secrets,
      preparedAt: null,
      lastUsedAt: now,
    },
    run: {
      id: randomUUID(),
      sandboxId,
      slot: input.slot,
      startedBy: input.userId,
      viaAgentConnection: input.agentConnectionId,
      build,
      buildDigest: digest,
      state: "PREPARING",
      credentialHash: null,
      migrations: null,
      startedAt: now,
      endedAt: null,
      endReason: null,
    },
  };
}
