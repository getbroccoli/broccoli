import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import { isUniqueViolation, type Orm, type Transact } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { ONE_LIVE_RUN_PER_SLOT, sandboxRepository } from "../db";
import {
  parseSandboxName,
  SANDBOX_SLOTS,
  type SandboxEndReason,
  type SandboxRunState,
  type SandboxSlot,
  type SandboxUrls,
  signSandboxTicket,
  SLOT_NAMES,
  slotReadout,
  slotAddress,
  slotUrl,
  type StartingData,
} from "../domain";
import type { PrepareLauncher, SandboxDatabases } from "../ports";
import { type SandboxesOverview, type SandboxSummary, summaryOf } from "./sandboxSummary";
import { createSandboxPreparation } from "./sandboxPreparation";
import { createRunEnding } from "./sandboxRunEnding";
import { randomSecret, readSandboxSecrets, sealSandboxSecrets } from "./sandboxSecrets";
import { newSandbox, requireStart } from "./requireStart";

/**
 * Live's side of sandboxes: starting, opening, stopping and ending runs, preparing their databases,
 * and the owner's reads. Only agents start sandboxes in the agent slot, and only people in the people slot.
 */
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
  /** Ends the sandbox's live run as stopped by a person; a stopped sandbox stays stopped. */
  stop(ctx: SecurityContext, input: { sandboxId: string }): Promise<void>;
  /** Live's release, each slot's address and readout, and every sandbox, most recently used first. */
  overview(ctx: SecurityContext, liveOrigin: () => Promise<string>): Promise<SandboxesOverview>;
  read(ctx: SecurityContext, sandboxId: string): Promise<SandboxSummary>;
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

/** The slots this installation composes, and when each one's runner last answered live. */
export interface SlotRunners {
  composed: readonly SandboxSlot[];
  lastContactAt(slot: SandboxSlot): Date | null;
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
  sandboxUrls,
  runners,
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
  sandboxUrls: SandboxUrls;
  runners: SlotRunners;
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
  });

  const urlOf = async (slot: SandboxSlot, liveOrigin: () => Promise<string>) =>
    slotUrl(slot, { liveOrigin: await liveOrigin(), overrides: sandboxUrls });

  return {
    async start(ctx, { name, slot, startingData }) {
      const { userId, agentConnectionId } = requireStart(ctx, { slot, startingData });
      const sandboxName = parseSandboxName(name);
      if (!runners.composed.includes(slot)) {
        throw new ApplicationError(
          "UNAVAILABLE",
          `This installation has no ${SLOT_NAMES[slot]} slot.`,
        );
      }
      const rows = newSandbox(
        { name: sandboxName, slot, startingData, release, userId, agentConnectionId },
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
          throw new ApplicationError(
            "CONFLICT",
            `The ${SLOT_NAMES[slot]} slot is busy; stop its sandbox first.`,
          );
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
      const id = parseUuid(sandboxId);
      const sandboxesRead = sandboxRepository(orm);
      const run = id && (await sandboxesRead.findLiveRun(id));
      const sandbox = id && (await sandboxesRead.find(id));
      if (!run || run.state !== "READY" || !sandbox) {
        throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
      }
      const ticket = signSandboxTicket(
        { sandboxId: sandbox.id, runId: run.id, userId: ctx.user.userId },
        readSandboxSecrets(secretBox, sandbox.secrets).sandboxKey,
        clock(),
      );
      return { url: `${await urlOf(run.slot, liveOrigin)}/sign-in#${ticket}` };
    },

    end: async (ctx, { runId, reason }) => {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      await endRun(runId, reason);
    },

    // shortcut: the owner's stop until the sandbox use cases own stop's authority; then this maps to theirs.
    async stop(ctx, { sandboxId }) {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      const id = parseUuid(sandboxId);
      const sandboxesRead = sandboxRepository(orm);
      if (!id || !(await sandboxesRead.find(id))) {
        throw sandboxNotFound();
      }
      const run = await sandboxesRead.findLiveRun(id);
      if (run) await endRun(run.id, "STOPPED_BY_PERSON");
    },

    async overview(ctx, liveOrigin) {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      const sandboxesRead = sandboxRepository(orm);
      const now = clock();
      const addresses = { liveOrigin: await liveOrigin(), overrides: sandboxUrls };
      const slots = [];
      for (const slot of SANDBOX_SLOTS) {
        const readout = slotReadout({
          composed: runners.composed.includes(slot),
          busy: (await sandboxesRead.findSlotRun(slot)) !== null,
          lastContactAt: runners.lastContactAt(slot),
          now,
        });
        slots.push({ slot, url: slotAddress(slot, addresses), readout });
      }
      return { release, slots, items: (await sandboxesRead.list()).map(summaryOf) };
    },

    async read(ctx, sandboxId) {
      ctx.requireOwnIdentity();
      ctx.require("DEVELOP_MODULES");
      const id = parseUuid(sandboxId);
      const found = id && (await sandboxRepository(orm).findListed(id));
      if (!found) {
        throw sandboxNotFound();
      }
      return summaryOf(found);
    },

    async readRun(ctx, runId, liveOrigin) {
      // The owner only holds the operation, and only the owner starts runs so far.
      ctx.require("DEVELOP_MODULES");
      const id = parseUuid(runId);
      const run = id && (await sandboxRepository(orm).findRun(id));
      if (!run) {
        throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
      }
      return {
        state: run.state,
        endReason: run.endReason,
        slotUrl: await urlOf(run.slot, liveOrigin),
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

function sandboxNotFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "This sandbox doesn't exist.");
}
