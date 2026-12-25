import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";

import { paginate } from "@getbroccoli/sdk/db";
import {
  AGENT_ACTIVITY_SORT_VALUES,
  agentActivityRepository,
  type AgentActivityCaller,
  type StoredAgentActivity,
} from "../db";
import type { AgentActivityOutcome } from "../domain";
import { agentUserOf } from "./agentUserOf";

/** How long a line of agent activity is kept: as long as an unused connection lasts. */
const ACTIVITY_KEPT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a person's agent did: one line per tool call, recorded as it happens and kept 30 days. */
export interface AgentActivityService {
  /** Records one tool call of the caller's agent and nudges their open pages; a failure to save is logged, never thrown. */
  recordCall: (ctx: SecurityContext, call: AgentCall) => Promise<void>;
  /** When Broccoli last answered this agent in the caller's recent activity. */
  lastAnsweredAt: (ctx: SecurityContext, connectionId: string) => Promise<Date | null>;
  /** The person's agent activity, newest first, paged, of one kind of caller or of all; empty for a caller who is no user. */
  listMyActivity: (
    ctx: SecurityContext,
    page: PageArgs & { caller?: AgentActivityCaller | null },
  ) => Promise<Connection<StoredAgentActivity>>;
  /** Deletes everyone's activity older than 30 days. */
  deleteOldActivity: (ctx: SecurityContext) => Promise<void>;
}

export interface AgentCall {
  clientId: string;
  tool: string;
  outcome: AgentActivityOutcome;
  /** Whether an answered call only read; false for changes, refused or failed calls. */
  readOnly: boolean;
  /** How many records the call returned, for tools that count; null otherwise. */
  resultCount: number | null;
  /** The token the call used; null for an OAuth connection. */
  agentTokenId: string | null;
}

export function createAgentActivityService({
  orm,
  transact,
  logger,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
}): AgentActivityService {
  return {
    async recordCall(ctx, call) {
      const userId = ctx.user?.userId;
      if (!userId) {
        return;
      }
      try {
        await transact(async (tx) => {
          await agentActivityRepository(tx).insert(userId, {
            ...call,
            connectionId: call.agentTokenId === null ? (ctx.agentConnection?.id ?? null) : null,
            calledAt: new Date(),
          });
          tx.publish("agentAccess.activity_recorded", { userId });
        });
      } catch {
        // The agent still gets its answer; the person's page only misses this line.
        logger.warn({ tool: call.tool, userId }, "Agent activity not saved");
      }
    },
    async lastAnsweredAt(ctx, connectionId) {
      const userId = agentUserOf(ctx);
      if (!userId) return null;
      return agentActivityRepository(orm).findLastAnswer(userId, connectionId, activityCutoff());
    },
    async listMyActivity(ctx, { caller, ...page }) {
      const userId = agentUserOf(ctx);
      return paginate(page, {
        order: { field: "NEWEST", direction: "DESC" },
        keysetValues: { NEWEST: AGENT_ACTIVITY_SORT_VALUES },
        fetch: async ({ after, limit }) =>
          userId ? agentActivityRepository(orm).findPage(userId, { after, limit, caller }) : [],
      });
    },
    async deleteOldActivity(ctx) {
      ctx.requireSystem();
      await agentActivityRepository(orm).deleteCalledBefore(activityCutoff());
    },
  };
}

function activityCutoff(): Date {
  return new Date(Date.now() - ACTIVITY_KEPT_DAYS * DAY_MS);
}
