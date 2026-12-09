import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  agentConnectionRepository,
  agentTokenRepository,
  type StoredAgentConnection,
  type StoredEndedAgentConnection,
} from "../db";
import { AGENT_TOKEN_CLIENT_ID, type AgentConnectionEnding, scopesOfAccess } from "../domain";
import { agentUserOf } from "./agentUserOf";

/** A connection unused this long ends. */
const UNUSED_CONNECTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A person's agent connections: allowing one, ending them, and reading the current one. */
export interface AgentConnectionService {
  /** Ends the person's connections of every client but the one they just allowed. */
  keepOnlyConnection: (
    ctx: SecurityContext,
    input: { userId: string; clientId: string },
  ) => Promise<void>;
  /**
   * The person an agent's call acts for, their connection of this client and the scopes they allow
   * it now, noting the use; null when the connection has ended or is not `connectionId`, or ending
   * it now when it went unused for 30 days. A token client's `connectionId` names a token.
   */
  useAgentConnection: (
    ctx: SecurityContext,
    input: { userId: string; clientId: string; connectionId?: string },
  ) => Promise<{ id: string; email: string; connectionId: string; scopes: string[] } | null>;
  /**
   * In the caller's transaction, locks the person so no connection of theirs ends before it
   * commits; the scopes the connection or token still allows, else null.
   */
  holdConnection: (
    ctx: SecurityContext,
    tx: Tx,
    input: { userId: string; clientId: string; connectionId: string },
  ) => Promise<{ scopes: string[] } | null>;
  /** Ends every connection of the person, for `reason`. */
  endConnections: (
    ctx: SecurityContext,
    input: { userId: string; reason: AgentConnectionEnding },
  ) => Promise<void>;
  /** Adds the OAuth resource agents name for the MCP server at this address, once. */
  ensureAgentResource: (ctx: SecurityContext, resource: string) => Promise<void>;
  /**
   * Deletes browser sessions that have expired. A token belongs to the session it was allowed in,
   * so this detaches the tokens of expired ones and the connection outlives the browser's sign-in.
   */
  detachExpiredSessions: (ctx: SecurityContext) => Promise<void>;
  /** The caller's own connection; null without one, or for a caller who is no user. */
  readMyAgentConnection: (ctx: SecurityContext) => Promise<StoredAgentConnection | null>;
  /**
   * The connection the caller's call acts through, of either kind, and its client; null without a
   * user or a connection, or when that connection has ended.
   */
  readConnectionOfCall: (ctx: SecurityContext) => Promise<{ id: string; clientId: string } | null>;
  /** Ends the caller's own connection, so its next call is refused; null when none was connected. */
  disconnectMyAgent: (ctx: SecurityContext) => Promise<StoredEndedAgentConnection | null>;
  /** The caller's most recently ended connection; null without one, or for a caller who is no user. */
  readMyLastEndedConnection: (ctx: SecurityContext) => Promise<StoredEndedAgentConnection | null>;
}

export function createAgentConnectionService({
  orm,
  transact,
  logger,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
}): AgentConnectionService {
  return {
    async keepOnlyConnection(ctx, { userId, clientId }) {
      ctx.requireSystem();
      const { allowed, ended } = await transact(async (tx) => {
        const connections = agentConnectionRepository(tx);
        await connections.lockPerson(userId);
        // Another Allow at the same moment may have replaced this one already; that one stays.
        if (!(await connections.findConnectionOf(userId, clientId))) {
          return { ended: [], allowed: null };
        }
        tx.publish("agentAccess.connection_changed", { userId });
        return {
          ended: await connections.endConnections(userId, clientId, {
            reason: "replaced_by_another_agent",
            endedAt: new Date(),
          }),
          allowed: await connections.findConnection(userId),
        };
      });
      if (allowed) {
        logger.info(
          { userId, connectionId: allowed.id, endedConnectionIds: ended.map(({ id }) => id) },
          "Agent connection allowed",
        );
      }
    },
    async useAgentConnection(ctx, { userId, clientId, connectionId }) {
      ctx.requireSystem();
      if (clientId === AGENT_TOKEN_CLIENT_ID) {
        return connectionOfToken(orm, userId, connectionId);
      }
      const connections = agentConnectionRepository(orm);
      const connection = await connections.findConnectionOf(userId, clientId);
      if (!connection || (connectionId !== undefined && connection.id !== connectionId)) {
        return null;
      }
      const now = new Date();
      if (now.getTime() - connection.lastUsedAt.getTime() > UNUSED_CONNECTION_DAYS * DAY_MS) {
        await endUnusedConnection({ transact, logger }, { userId, clientId });
        return null;
      }
      await connections.touchConnection(connection.id, now);
      return {
        id: userId,
        email: connection.email,
        connectionId: connection.id,
        scopes: connection.scopes,
      };
    },
    async holdConnection(ctx, tx, { userId, clientId, connectionId }) {
      ctx.requireSystem();
      const connections = agentConnectionRepository(tx);
      await connections.lockPerson(userId);
      if (clientId === AGENT_TOKEN_CLIENT_ID) {
        const token = await agentTokenRepository(tx).findLiveById(userId, connectionId, new Date());
        return token ? { scopes: scopesOfAccess(token.access) } : null;
      }
      const connection = await connections.findConnectionOf(userId, clientId);
      return connection?.id === connectionId ? { scopes: connection.scopes } : null;
    },
    async endConnections(ctx, { userId, reason }) {
      ctx.requireSystem();
      await endAllConnections({ transact, logger }, { userId, reason, revokeTokens: true });
    },
    async ensureAgentResource(ctx, resource) {
      ctx.requireSystem();
      await agentConnectionRepository(orm).ensureResource(resource);
    },
    async detachExpiredSessions(ctx) {
      ctx.requireSystem();
      await agentConnectionRepository(orm).deleteExpiredSessions(new Date());
    },
    async readMyAgentConnection(ctx) {
      const userId = agentUserOf(ctx);
      return userId ? agentConnectionRepository(orm).findConnection(userId) : null;
    },
    async readConnectionOfCall(ctx) {
      const userId = agentUserOf(ctx);
      const callConnection = ctx.agentConnection;
      if (!userId || !callConnection) {
        return null;
      }
      // A token's id is a uuid; an OAuth connection's is not, so it never reaches the uuid column.
      const tokenId = parseUuid(callConnection.id);
      const token = tokenId
        ? await agentTokenRepository(orm).findLiveById(userId, tokenId, new Date())
        : null;
      if (token) {
        return { id: token.id, clientId: AGENT_TOKEN_CLIENT_ID };
      }
      const connection = await agentConnectionRepository(orm).findConnection(userId);
      return connection?.id === callConnection.id
        ? { id: connection.id, clientId: connection.clientId }
        : null;
    },
    async disconnectMyAgent(ctx) {
      if (!ctx.user) {
        throw new ApplicationError(
          "FORBIDDEN",
          "Only a signed-in person can disconnect their agent.",
        );
      }
      ctx.requireOwnIdentity();
      const { userId } = ctx.user;
      const ended = await endAllConnections(
        { transact, logger },
        { userId, reason: "disconnected_by_person", revokeTokens: false },
      );
      // The same pick as the page's next read, when several connections ended at once.
      return ended.length > 0 ? agentConnectionRepository(orm).findLastEnding(userId) : null;
    },
    async readMyLastEndedConnection(ctx) {
      const userId = agentUserOf(ctx);
      return userId ? agentConnectionRepository(orm).findLastEnding(userId) : null;
    },
  };
}

/** The live token `connectionId` of the person, as the connection a token's call makes. */
async function connectionOfToken(
  orm: Orm,
  userId: string,
  connectionId: string | undefined,
): Promise<{ id: string; email: string; connectionId: string; scopes: string[] } | null> {
  if (!connectionId) {
    return null;
  }
  const now = new Date();
  const tokens = agentTokenRepository(orm);
  const token = await tokens.findLiveById(userId, connectionId, now);
  if (!token) {
    return null;
  }
  await tokens.touchLastUse(token.id, now);
  return {
    id: userId,
    email: token.email,
    connectionId: token.id,
    scopes: scopesOfAccess(token.access),
  };
}

/** Ends every connection of the person, for `reason`, and returns them. */
async function endAllConnections(
  { transact, logger }: { transact: Transact; logger: Logger },
  {
    userId,
    reason,
    revokeTokens,
  }: { userId: string; reason: AgentConnectionEnding; revokeTokens: boolean },
): Promise<StoredEndedAgentConnection[]> {
  const { ended, revokedTokenIds } = await transact(async (tx) => {
    const connections = agentConnectionRepository(tx);
    await connections.lockPerson(userId);
    const ended = await connections.endConnections(userId, null, { reason, endedAt: new Date() });
    const revokedTokenIds = revokeTokens
      ? await agentTokenRepository(tx).revokeAllLive(userId, new Date())
      : [];
    if (ended.length > 0 || revokedTokenIds.length > 0) {
      tx.publish("agentAccess.connection_changed", { userId });
    }
    return { ended, revokedTokenIds };
  });
  if (ended.length > 0) {
    logger.info(
      { userId, endedConnectionIds: ended.map(({ id }) => id), reason },
      "Agent connections ended",
    );
  }
  if (revokedTokenIds.length > 0) {
    logger.info({ userId, agentTokenIds: revokedTokenIds, reason }, "Agent tokens revoked");
  }
  return ended;
}

/** Ends the unused connection of this client only, so a replacement allowed meanwhile stays. */
async function endUnusedConnection(
  { transact, logger }: { transact: Transact; logger: Logger },
  { userId, clientId }: { userId: string; clientId: string },
): Promise<void> {
  const ended = await transact(async (tx) => {
    const connections = agentConnectionRepository(tx);
    await connections.lockPerson(userId);
    const ended = await connections.endConnection(userId, clientId, {
      reason: "ended_after_30_days_unused",
      endedAt: new Date(),
    });
    if (ended) tx.publish("agentAccess.connection_changed", { userId });
    return ended;
  });
  if (ended) {
    logger.info(
      { userId, endedConnectionIds: [ended.id], reason: ended.reason },
      "Agent connections ended",
    );
  }
}
