import {
  afterKeyset,
  and,
  eq,
  isNull,
  isUniqueViolation,
  keysetOrder,
  type KeysetRow,
  type Orm,
  orderByKeyset,
  ormOf,
  sql,
  type Tx,
} from "@getbroccoli/sdk/db";
import { z } from "zod";

import { user } from "../../auth";
import { AgentTokenNameTakenError, type AgentTokenPermission } from "../domain";
import { AGENT_TOKEN_LIVE_NAME_UNIQUE, agentTokens } from "./agentTokensTable";

/** People's scoped agent tokens: creating them, listing them, revoking them and checking a secret. */
export interface AgentTokenRepository {
  /** Stores a new token; another live token of the person already named `token.name` reads as taken. */
  insert(token: NewAgentToken): Promise<StoredAgentToken>;
  /** Revokes the person's live token with `id`; null when they have no such live token. */
  revokeLive(userId: string, id: string, revokedAt: Date): Promise<StoredAgentToken | null>;
  /** Revokes every live token of the person, returning their ids. */
  revokeAllLive(userId: string, revokedAt: Date): Promise<string[]>;
  /** Up to `limit` of the person's live and expired tokens, newest first, older than `after`. */
  findPage(
    userId: string,
    page: { after: AgentTokenSortValues | null; limit: number },
  ): Promise<KeysetRow<StoredAgentToken, AgentTokenSortValues>[]>;
  /** The token a secret's hash names, its person's email and whether it still lives. */
  findBySecretHash(secretHash: string): Promise<AgentTokenOfSecret | null>;
  /** The person's token `id` with the email and powers of a call it makes, when live at `now`. */
  findLiveById(userId: string, id: string, now: Date): Promise<AgentTokenInUse | null>;
  /** Notes that the token was used at `now`. */
  touchLastUse(tokenId: string, now: Date): Promise<void>;
}

export interface StoredAgentToken {
  id: string;
  name: string;
  modules: string[];
  writeModules: string[];
  permissions: AgentTokenPermission[];
  createdAt: Date;
  expiresAt: Date;
  lastUsedAt: Date | null;
}

/** A new token's own values; its id and revoked time come from the row. */
export interface NewAgentToken {
  userId: string;
  name: string;
  secretHash: string;
  modules: string[];
  writeModules: string[];
  permissions: AgentTokenPermission[];
  createdAt: Date;
  expiresAt: Date;
}

export interface AgentTokenOfSecret {
  id: string;
  userId: string;
  email: string;
  modules: string[];
  writeModules: string[];
  permissions: AgentTokenPermission[];
  expiresAt: Date;
  revokedAt: Date | null;
}

/** A live token as a call it makes reads it: its id, its person's email and what it may do. */
export interface AgentTokenInUse {
  id: string;
  email: string;
  writeModules: string[];
  permissions: AgentTokenPermission[];
}

/** A token's sort values in a cursor: its creation time, then its id. */
export type AgentTokenSortValues = [Date, string];

export const AGENT_TOKEN_SORT_VALUES = z.tuple([z.coerce.date(), z.uuid()]);

export function agentTokenRepository(db: Orm | Tx): AgentTokenRepository {
  const orm = () => ormOf(db);
  return {
    async insert(token) {
      try {
        const [row] = await orm().insert(agentTokens).values(token).returning(TOKEN_COLUMNS);
        return row!;
      } catch (error) {
        throw isUniqueViolation(error, AGENT_TOKEN_LIVE_NAME_UNIQUE)
          ? new AgentTokenNameTakenError()
          : error;
      }
    },
    async revokeLive(userId, id, revokedAt) {
      const [row] = await orm()
        .update(agentTokens)
        .set({ revokedAt })
        .where(
          and(
            eq(agentTokens.id, id),
            eq(agentTokens.userId, userId),
            isNull(agentTokens.revokedAt),
          ),
        )
        .returning(TOKEN_COLUMNS);
      return row ?? null;
    },
    async revokeAllLive(userId, revokedAt) {
      const rows = await orm()
        .update(agentTokens)
        .set({ revokedAt })
        .where(and(eq(agentTokens.userId, userId), isNull(agentTokens.revokedAt)))
        .returning({ id: agentTokens.id });
      return rows.map(({ id }) => id);
    },
    async findPage(userId, { after, limit }) {
      const rows = await orm()
        .select(TOKEN_COLUMNS)
        .from(agentTokens)
        .where(
          and(
            eq(agentTokens.userId, userId),
            isNull(agentTokens.revokedAt),
            after ? afterKeyset(NEWEST_FIRST, after) : undefined,
          ),
        )
        .orderBy(...orderByKeyset(NEWEST_FIRST))
        .limit(limit);
      return rows.map((row) => ({ node: row, values: [row.createdAt, row.id] }));
    },
    async findBySecretHash(secretHash) {
      const [row] = await orm()
        .select({
          id: agentTokens.id,
          userId: agentTokens.userId,
          email: user.email,
          modules: agentTokens.modules,
          writeModules: agentTokens.writeModules,
          permissions: agentTokens.permissions,
          expiresAt: agentTokens.expiresAt,
          revokedAt: agentTokens.revokedAt,
        })
        .from(agentTokens)
        .innerJoin(user, eq(user.id, agentTokens.userId))
        .where(eq(agentTokens.secretHash, secretHash));
      return row ?? null;
    },
    async findLiveById(userId, id, now) {
      const [row] = await orm()
        .select({
          id: agentTokens.id,
          email: user.email,
          writeModules: agentTokens.writeModules,
          permissions: agentTokens.permissions,
          expiresAt: agentTokens.expiresAt,
        })
        .from(agentTokens)
        .innerJoin(user, eq(user.id, agentTokens.userId))
        .where(
          and(
            eq(agentTokens.id, id),
            eq(agentTokens.userId, userId),
            isNull(agentTokens.revokedAt),
          ),
        );
      return row && row.expiresAt > now
        ? {
            id: row.id,
            email: row.email,
            writeModules: row.writeModules,
            permissions: row.permissions,
          }
        : null;
    },
    async touchLastUse(tokenId, now) {
      await orm().update(agentTokens).set({ lastUsedAt: now }).where(eq(agentTokens.id, tokenId));
    },
  };
}

/** A token's stored columns, as every read and write returns them. */
const TOKEN_COLUMNS = {
  id: agentTokens.id,
  name: agentTokens.name,
  modules: agentTokens.modules,
  writeModules: agentTokens.writeModules,
  permissions: agentTokens.permissions,
  createdAt: agentTokens.createdAt,
  expiresAt: agentTokens.expiresAt,
  lastUsedAt: agentTokens.lastUsedAt,
};

/** The person's newest token first, the id breaking ties. */
const NEWEST_FIRST = keysetOrder(
  [{ expression: sql`${agentTokens.createdAt}`, descending: true }],
  sql`${agentTokens.id}`,
  true,
);
