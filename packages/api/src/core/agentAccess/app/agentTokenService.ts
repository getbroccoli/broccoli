import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Connection, Orm, PageArgs, Transact } from "@getbroccoli/sdk/db";
import { paginate } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  AGENT_TOKEN_SORT_VALUES,
  agentConnectionRepository,
  agentTokenRepository,
  type StoredAgentToken,
} from "../db";
import {
  type AgentTokenArea,
  type AgentTokenPermission,
  AgentTokenNameTakenError,
  grantablePermissions,
  hashAgentTokenSecret,
  newAgentTokenSecret,
  type NewAgentTokenInput,
  parseNewAgentToken,
} from "../domain";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A person's scoped agent tokens: create one for their unattended agents, list and revoke them,
 * and check a secret on every call.
 */
export interface AgentTokenService {
  /** The areas a token may name, as this server offers them. */
  readonly areas: readonly AgentTokenArea[];
  /** Creates a token for the caller and returns its plain secret, the only time it exists. */
  createToken: (
    ctx: SecurityContext,
    input: NewAgentTokenInput,
  ) => Promise<{ token: StoredAgentToken; secret: string }>;
  /** Revokes the caller's own token; a token of another person or a revoked one reads as not found. */
  revokeToken: (ctx: SecurityContext, input: { id: string }) => Promise<StoredAgentToken>;
  /** The caller's live and expired tokens, newest first, paged; empty for a caller who is no person. */
  listMyTokens: (ctx: SecurityContext, page: PageArgs) => Promise<Connection<StoredAgentToken>>;
  /** The permissions the caller may give a token: PUBLISH only the owner. */
  grantablePermissions: (ctx: SecurityContext) => AgentTokenPermission[];
  /** Who and what a live token's secret names, noting the use; null when it is unknown, revoked or expired. */
  useToken: (ctx: SecurityContext, input: { secret: string }) => Promise<AgentTokenUse | null>;
}

/** Who and what a live token's secret names, for the call it authenticates. */
export interface AgentTokenUse {
  userId: string;
  email: string;
  tokenId: string;
  modules: string[];
  /** The `modules` it may also change things in. */
  writeModules: string[];
  permissions: AgentTokenPermission[];
}

export function createAgentTokenService({
  orm,
  transact,
  logger,
  areas,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  areas: readonly AgentTokenArea[];
}): AgentTokenService {
  return {
    areas,
    async createToken(ctx, input) {
      const userId = ownUserIdOf(ctx);
      const grantable = grantablePermissions(ctx);
      if (input.permissions?.some((permission) => !grantable.includes(permission))) {
        throw invalidInput([{ field: "permissions", code: "not_allowed" }]);
      }
      const parsed = parseNewAgentToken(input, areas);
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + parsed.expiresInDays * DAY_MS);
      const secret = newAgentTokenSecret();
      try {
        const token = await transact(async (tx) => {
          const token = await agentTokenRepository(tx).insert({
            userId,
            name: parsed.name,
            secretHash: hashAgentTokenSecret(secret),
            modules: parsed.modules,
            writeModules: parsed.writeModules,
            permissions: parsed.permissions,
            createdAt,
            expiresAt,
          });
          tx.publish("agentAccess.connection_changed", { userId });
          return token;
        });
        logger.info({ userId, agentTokenId: token.id }, "Agent token created");
        return { token, secret };
      } catch (error) {
        throw error instanceof AgentTokenNameTakenError
          ? invalidInput([{ field: "name", code: "taken" }])
          : error;
      }
    },
    async revokeToken(ctx, { id }) {
      const userId = ownUserIdOf(ctx);
      const token = await transact(async (tx) => {
        // The same lock as a call's holdConnection, so a revoke never crosses a link upload.
        await agentConnectionRepository(tx).lockPerson(userId);
        const token = await agentTokenRepository(tx).revokeLive(userId, id, new Date());
        if (!token) {
          throw new ApplicationError("NOT_FOUND", "Agent token not found.");
        }
        tx.publish("agentAccess.connection_changed", { userId });
        return token;
      });
      logger.info({ userId, agentTokenId: token.id }, "Agent token revoked");
      return token;
    },
    async listMyTokens(ctx, page) {
      const userId = ownUserIdOf(ctx);
      return paginate(page, {
        order: { field: "NEWEST", direction: "DESC" },
        keysetValues: { NEWEST: AGENT_TOKEN_SORT_VALUES },
        fetch: async ({ after, limit }) =>
          agentTokenRepository(orm).findPage(userId, { after, limit }),
      });
    },
    grantablePermissions,
    async useToken(ctx, { secret }) {
      ctx.requireSystem();
      const tokens = agentTokenRepository(orm);
      const token = await tokens.findBySecretHash(hashAgentTokenSecret(secret));
      if (!token) {
        logger.warn({ reason: "unknown" }, "Agent token refused");
        return null;
      }
      const now = new Date();
      if (token.revokedAt) {
        logger.warn({ agentTokenId: token.id, reason: "revoked" }, "Agent token refused");
        return null;
      }
      if (token.expiresAt <= now) {
        logger.warn({ agentTokenId: token.id, reason: "expired" }, "Agent token refused");
        return null;
      }
      await tokens.touchLastUse(token.id, now);
      return {
        userId: token.userId,
        email: token.email,
        tokenId: token.id,
        modules: token.modules,
        writeModules: token.writeModules,
        permissions: token.permissions,
      };
    },
  };
}

/** The caller's own user id; refuses an agent, someone acting as another employee, or no person. */
function ownUserIdOf(ctx: SecurityContext): string {
  if (ctx.agentConnection) {
    throw new ApplicationError("FORBIDDEN", "An agent cannot manage agent tokens.");
  }
  if (ctx.actor) {
    throw new ApplicationError("FORBIDDEN", "Stop acting as someone else to do this.");
  }
  if (!ctx.user) {
    throw new ApplicationError(
      "FORBIDDEN",
      "Only a signed-in person can manage their agent tokens.",
    );
  }
  return ctx.user.userId;
}
