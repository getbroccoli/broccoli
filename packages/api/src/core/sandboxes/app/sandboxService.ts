import { randomBytes, randomUUID } from "node:crypto";
import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import { requireAgentWriteScope, type SecurityContext } from "@broccoli/sdk/security";

import { ONE_LIVE_RUN_PER_SLOT, sandboxRepository, type StoredSandbox } from "../db";
import {
  buildDigest,
  type SandboxBuild,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  signSandboxTicket,
  slotOrigin,
  type StartingData,
} from "../domain";
import type { PrepareLauncher, SandboxDatabases } from "../ports";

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
}

/** What live keeps encrypted for a sandbox. */
interface SandboxSecrets {
  databasePassword: string;
  sandboxKey: string;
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
  /** Now; tests pass their own. */
  clock?: () => Date;
}): SandboxService {
  const readSecrets = (sandbox: StoredSandbox): SandboxSecrets =>
    JSON.parse(secretBox.decrypt(sandbox.secrets)) as SandboxSecrets;
  const sealSecrets = (secrets: SandboxSecrets) => secretBox.encrypt(JSON.stringify(secrets));

  /** Ends the run inside `tx` when it is in one of `from` (any live state when absent); true when it ended now. */
  const endRunIn = async (
    tx: Tx,
    runId: string,
    reason: SandboxEndReason,
    from?: readonly SandboxRunState[],
  ): Promise<boolean> => {
    const runs = sandboxRepository(tx);
    const run = await runs.findRun(runId);
    if (!run) {
      throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
    }
    await runs.lock(run.sandboxId);
    const current = await runs.findRun(runId);
    if (from && !from.includes(current!.state)) {
      return false;
    }
    if (!(await runs.endRun(runId, reason, clock()))) {
      return false;
    }
    await jobs.send(tx, "sandboxes.endLogin", { sandboxId: run.sandboxId });
    return true;
  };

  const endRun = async (
    runId: string,
    reason: SandboxEndReason,
    from?: readonly SandboxRunState[],
  ): Promise<void> => {
    if (await transact((tx) => endRunIn(tx, runId, reason, from))) {
      logger.info({ runId, reason }, "Sandbox run ended");
    }
  };

  /**
   * Under the sandbox lock: rebuilds an unprepared database, or reopens a prepared one, with a fresh
   * password. Null when the run is no longer waiting for prepare.
   */
  const openDatabase = (runId: string) =>
    transact(async (tx) => {
      const runs = sandboxRepository(tx);
      const run = await runs.findRun(runId);
      if (!run) {
        return null;
      }
      const sandbox = (await runs.lock(run.sandboxId))!;
      const current = (await runs.findRun(runId))!;
      if (current.endedAt || current.state !== "PREPARING") {
        return null;
      }
      const password = randomSecret();
      if (!sandbox.preparedAt) {
        await databases.drop(sandbox.id);
        await databases.create(sandbox.id, password);
      }
      await databases.allowLogin(sandbox.id, password);
      await runs.saveSecrets(
        sandbox.id,
        sealSecrets({ ...readSecrets(sandbox), databasePassword: password }),
      );
      return { sandbox, password };
    });

  const prepare = async (runId: string): Promise<void> => {
    const opened = await openDatabase(runId);
    if (!opened) {
      return;
    }
    const { sandbox, password } = opened;
    const prepared = sandbox.preparedAt !== null;
    if (!prepared) {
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
    const released = await transact(async (tx) => {
      const runs = sandboxRepository(tx);
      await runs.lock(sandbox.id);
      // An end or a newer prepare attempt during prepare wins: this one changes nothing.
      if (!(await runs.moveRun(runId, ["PREPARING"], "RELEASING"))) {
        return false;
      }
      if (!prepared) {
        await runs.setPreparedAt(sandbox.id, clock());
      }
      return true;
    });
    if (released) {
      logger.info({ runId, sandboxId: sandbox.id }, "Sandbox run prepared");
    }
  };

  return {
    async start(ctx, { name, slot, startingData }) {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      if (slot === "PEOPLE") {
        throw new ApplicationError("UNAVAILABLE", "The people slot isn't available yet.");
      }
      if (!ctx.user || !ctx.agentConnection) {
        throw new ApplicationError(
          "FORBIDDEN",
          "Only an agent can start a sandbox in the agent slot.",
        );
      }
      requireAgentWriteScope(ctx);
      if (startingData !== "DEMO_DATA") {
        throw new ApplicationError("UNAVAILABLE", "Only demo data is available as starting data.");
      }
      const userId = ctx.user.userId;
      const build: SandboxBuild = { release, packages: [] };
      const digest = buildDigest(build);
      const now = clock();
      const sandboxId = randomUUID();
      const runId = randomUUID();
      try {
        await transact(async (tx) => {
          await sandboxRepository(tx).insert(
            {
              id: sandboxId,
              name,
              createdBy: userId,
              slot,
              build,
              buildDigest: digest,
              startingData,
              secrets: sealSecrets({ databasePassword: randomSecret(), sandboxKey: randomSecret() }),
              preparedAt: null,
              lastUsedAt: now,
            },
            {
              id: runId,
              sandboxId,
              slot,
              startedBy: userId,
              viaAgentConnection: ctx.agentConnection!.id,
              build,
              buildDigest: digest,
              state: "PREPARING",
              credentialHash: null,
              migrations: null,
              startedAt: now,
              endedAt: null,
              endReason: null,
            },
          );
          await jobs.send(tx, "sandboxes.prepareRun", { runId });
        });
      } catch (error) {
        if (isUniqueViolation(error, ONE_LIVE_RUN_PER_SLOT)) {
          throw new ApplicationError("CONFLICT", "The agent slot is busy; stop its sandbox first.");
        }
        throw error;
      }
      return { sandboxId, runId };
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
        readSecrets(sandbox).sandboxKey,
        clock(),
      );
      return { url: `${slotOrigin(await liveOrigin(), run.slot)}/sign-in#${ticket}` };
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
        slotUrl: slotOrigin(await liveOrigin(), run.slot),
      };
    },

    async prepareRun(ctx, runId) {
      ctx.requireSystem();
      try {
        await prepare(runId);
      } catch (error) {
        // A SQLSTATE or system code only; a message can name the sandbox server.
        logger.warn({ runId, code: errorCode(error) }, "Sandbox prepare failed");
        // Fails only a run still waiting for prepare; a throw here retries the job.
        await endRun(runId, "FAILED", ["PREPARING"]);
      }
    },

    async endLogin(ctx, sandboxId) {
      ctx.requireSystem();
      const ended = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        await runs.lock(sandboxId);
        // A live run's prepare job owns the login now.
        if (await runs.findLiveRun(sandboxId)) {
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

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

function randomSecret(): string {
  return randomBytes(32).toString("base64url");
}
