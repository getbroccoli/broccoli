import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createAgentConnectionService } from "../../agentAccess";
import {
  autoPublishRepository,
  type ModuleBuild,
  moduleBuildsRepository,
  sandboxRepository,
} from "../db";
import { PreviewChangedError, requireBuildOwner } from "../domain";
import type { VersionPublishInput } from "./buildApprovals";
import { type AgentConnectionOfCall, conflict } from "./publishRequest";

const identifier = z.uuid();

type Published = { attempt: ModuleBuild; created: boolean };

/** The owner's switch that lets their own agent publish what it marks ready. */
export interface AutoPublish {
  /** Turns auto-publish on for the owner's connected agent, or off; the owner's own session only. */
  setAutoPublish(ctx: SecurityContext, input: { on: boolean }): Promise<boolean>;
  /** Whether auto-publish is on for the connection the owner's agent has now. */
  autoPublish(ctx: SecurityContext): Promise<boolean>;
  /**
   * After the owner's own agent marks its preview ready: publishes the reviewed run for a switch
   * still on and skips anything else, a replacement build included; null when it skipped.
   */
  publishMarked(ctx: SecurityContext, input: VersionPublishInput): Promise<Published | null>;
}

export function createAutoPublish({
  orm,
  transact,
  logger,
  clock,
  publish,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  clock: () => Date;
  publish: (
    owner: { userId: string },
    input: VersionPublishInput,
    agentConnection: AgentConnectionOfCall,
  ) => Promise<Published>;
}): AutoPublish {
  const switches = autoPublishRepository(orm);
  const connections = createAgentConnectionService({ orm, transact, logger });
  const ownerConnectionId = async (ctx: SecurityContext) =>
    (await connections.readMyAgentConnection(ctx))?.id ?? null;

  return {
    async setAutoPublish(ctx, { on }) {
      const { userId } = requireBuildOwner(ctx, "Only the owner can change auto-publish.");
      if (!on) {
        await switches.turnOff(userId);
        logger.info({ userId }, "Auto-publish turned off");
        return false;
      }
      const connectionId = await ownerConnectionId(ctx);
      if (!connectionId) throw conflict("Connect your agent first.");
      await switches.turnOn(userId, connectionId, clock());
      logger.info({ userId, connectionId }, "Auto-publish turned on");
      return true;
    },

    async autoPublish(ctx) {
      const { userId } = requireBuildOwner(ctx, "Only the owner can read auto-publish.");
      const turnedOnFor = await switches.findConnectionId(userId);
      return turnedOnFor !== null && turnedOnFor === (await ownerConnectionId(ctx));
    },

    async publishMarked(ctx, { sandboxId, runId, buildDigest }) {
      const skip = (reason: string) => {
        logger.info({ sandboxId, reason }, "Auto-publish skipped");
        return null;
      };
      const user = ctx.user;
      const connection = ctx.agentConnection;
      if (!user?.isOwner || !connection || ctx.actor) return skip("NOT_OWNER");
      if ((await switches.findConnectionId(user.userId)) !== connection.id) {
        return skip("SWITCH_OFF");
      }
      const sandboxes = sandboxRepository(orm);
      const sandbox = identifier.safeParse(sandboxId).success
        ? await sandboxes.find(sandboxId)
        : null;
      if (sandbox?.createdBy !== user.userId) return skip("NOT_OWNER");
      const ofCall = await connections.readConnectionOfCall(ctx);
      if (ofCall?.id !== connection.id) return skip("SWITCH_OFF");
      const run = await sandboxes.findLiveRun(sandboxId);
      if (
        !run ||
        run.id !== runId ||
        run.buildDigest !== buildDigest ||
        run.buildDigest !== sandbox.readyDigest
      ) {
        return skip("MARK_MOVED");
      }
      const last = await moduleBuildsRepository(orm).latestOfDigest(run.buildDigest);
      if (last?.phase === "RELEASE_REVERTED") return skip("UNDONE_BEFORE");
      try {
        const result = await publish(user, { sandboxId, runId, buildDigest }, ofCall);
        return result.created ? result : skip("PENDING");
      } catch (error) {
        // The review request stands; the owner publishes from Studio.
        if (error instanceof PreviewChangedError) return skip("MARK_MOVED");
        if (!(error instanceof ApplicationError)) throw error;
        return skip("REFUSED");
      }
    },
  };
}
