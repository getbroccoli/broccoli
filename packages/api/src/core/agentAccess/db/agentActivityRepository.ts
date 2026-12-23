import { and, desc, eq, gte, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { oauthClient } from "../../auth";
import type { KeysetRow } from "@getbroccoli/sdk/db";
import type { AgentActivityOutcome } from "../domain";
import { agentActivity } from "./agentActivityTable";
import { agentTokens } from "./agentTokensTable";

/** People's agent activity: one line per tool call of their agent. */
export interface AgentActivityRepository {
  insert(userId: string, line: NewAgentActivity): Promise<void>;
  /** Latest successful OAuth tool call for this person and client since access was granted. */
  findLastAnswer(userId: string, clientId: string, since: Date): Promise<Date | null>;
  /** Up to `limit` of the person's lines, newest first, older than the line `after`. */
  findPage(
    userId: string,
    page: { after: AgentActivitySortValues | null; limit: number },
  ): Promise<KeysetRow<StoredAgentActivity, AgentActivitySortValues>[]>;
  /** Deletes everyone's lines from before `cutoff`. */
  deleteCalledBefore(cutoff: Date): Promise<void>;
}

export interface StoredAgentActivity {
  id: string;
  clientId: string;
  /** The name the agent gave itself; null when it gave none. */
  clientName: string | null;
  tool: string;
  outcome: AgentActivityOutcome;
  /** Whether an answered call only read; false for changes, refused or failed calls. */
  readOnly: boolean;
  /** How many records the call returned, for tools that count; null otherwise. */
  resultCount: number | null;
  /** The token the call used; null for an OAuth connection. */
  agentTokenId: string | null;
  /** The token's name, which stays after a revoke; null for an OAuth connection. */
  tokenName: string | null;
  calledAt: Date;
}

export type NewAgentActivity = Omit<StoredAgentActivity, "id" | "clientName" | "tokenName">;

/** A line's sort values in a cursor: its id. */
export type AgentActivitySortValues = [string];

// Eighteen digits always fit the signed 64-bit id; a longer one is no cursor this API issued.
export const AGENT_ACTIVITY_SORT_VALUES = z.tuple([z.string().regex(/^\d{1,18}$/)]);

export function agentActivityRepository(db: Orm | Tx): AgentActivityRepository {
  const orm = () => ormOf(db);
  return {
    async insert(userId, line) {
      await orm()
        .insert(agentActivity)
        .values({ userId, ...line });
    },
    async findLastAnswer(userId, clientId, since) {
      const [answer] = await orm()
        .select({ calledAt: agentActivity.calledAt })
        .from(agentActivity)
        .where(
          and(
            eq(agentActivity.userId, userId),
            eq(agentActivity.clientId, clientId),
            isNull(agentActivity.agentTokenId),
            eq(agentActivity.outcome, "answered_by_broccoli"),
            gte(agentActivity.calledAt, since),
          ),
        )
        .orderBy(desc(agentActivity.id))
        .limit(1);
      return answer?.calledAt ?? null;
    },
    async findPage(userId, { after, limit }) {
      const rows = await orm()
        .select({
          id: agentActivity.id,
          clientId: agentActivity.clientId,
          clientName: oauthClient.name,
          tool: agentActivity.tool,
          outcome: agentActivity.outcome,
          readOnly: agentActivity.readOnly,
          resultCount: agentActivity.resultCount,
          agentTokenId: agentActivity.agentTokenId,
          tokenName: agentTokens.name,
          calledAt: agentActivity.calledAt,
        })
        .from(agentActivity)
        .leftJoin(oauthClient, eq(oauthClient.clientId, agentActivity.clientId))
        .leftJoin(agentTokens, eq(agentTokens.id, agentActivity.agentTokenId))
        .where(
          and(
            eq(agentActivity.userId, userId),
            after ? lt(agentActivity.id, BigInt(after[0])) : undefined,
          ),
        )
        .orderBy(desc(agentActivity.id))
        .limit(limit);
      return rows.map(({ id, ...line }) => ({
        node: { id: String(id), ...line },
        values: [String(id)],
      }));
    },
    async deleteCalledBefore(cutoff) {
      await orm().delete(agentActivity).where(lt(agentActivity.calledAt, cutoff));
    },
  };
}
