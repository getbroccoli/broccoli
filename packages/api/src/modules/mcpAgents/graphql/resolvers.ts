import { mutationPayload, toEnum } from "@getbroccoli/sdk/graphql";

import {
  AGENT_TOKEN_DEFAULT_DAYS,
  AGENT_TOKEN_MAX_DAYS,
  type AgentActivityService,
  type AgentConnectionService,
  type AgentTokenService,
  type StoredAgentToken,
  type StoredEndedAgentConnection,
} from "../../../core/agentAccess";
import type { Resolvers, ResolversTypes } from "../../../core/graphql";

export function createResolvers(
  connections: AgentConnectionService,
  activity: AgentActivityService,
  tokens: AgentTokenService,
): Resolvers {
  return {
    Query: {
      myAgentActivity: async (_parent, args, context) => {
        const page = await activity.listMyActivity(context.getActor(), {
          ...args,
          caller: args.caller && ACTIVITY_CALLERS[args.caller],
        });
        return {
          ...page,
          edges: page.edges.map(({ cursor, node }) => ({
            cursor,
            node: { ...node, outcome: toEnum(node.outcome) },
          })),
        };
      },
      myAgentConnection: (_parent, _args, context) =>
        connections.readMyAgentConnection(context.getActor()),
      myLastEndedAgentConnection: async (_parent, _args, context) =>
        toGraphql(await connections.readMyLastEndedConnection(context.getActor())),
      myAgentTokens: async (_parent, args, context) => {
        const page = await tokens.listMyTokens(context.getActor(), args);
        return {
          ...page,
          edges: page.edges.map(({ cursor, node }) => ({ cursor, node: agentTokenOf(node) })),
        };
      },
      agentTokenOptions: (_parent, _args, context) => ({
        areas: tokens.areas.map((area) => ({ ...area, accessChoices: [...area.accessChoices] })),
        permissions: tokens.grantablePermissions(context.getActor()),
        defaultDays: AGENT_TOKEN_DEFAULT_DAYS,
        maxDays: AGENT_TOKEN_MAX_DAYS,
      }),
    },
    AgentConnection: {
      lastAnsweredAt: (connection, _args, context) =>
        activity.lastAnsweredAt(context.getActor(), connection.id),
    },
    Mutation: {
      mcpAgents: () => ({}),
    },
    McpAgentsMutations: {
      disconnect: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["AgentConnectionMutationPayload"]>(async () => ({
          endedAgentConnection: toGraphql(await connections.disconnectMyAgent(context.getActor())),
        })),
      createAgentToken: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["CreateAgentTokenPayload"]>(async () => {
          const { token, secret } = await tokens.createToken(context.getActor(), input);
          return { agentToken: agentTokenOf(token), secret };
        }, ["INVALID_INPUT"]),
      revokeAgentToken: (_parent, { id }, context) =>
        mutationPayload<ResolversTypes["RevokeAgentTokenPayload"]>(
          async () => ({
            agentToken: agentTokenOf(await tokens.revokeToken(context.getActor(), { id })),
          }),
          ["NOT_FOUND"],
        ),
    },
  };
}

const ACTIVITY_CALLERS = {
  CONNECTED_AGENT: "connected_agent",
  AGENT_TOKEN: "agent_token",
} as const;

/** A stored token as the API shows it: each area with its access, and whether its expiry has passed. */
function agentTokenOf({ modules, writeModules, ...token }: StoredAgentToken) {
  return {
    ...token,
    areas: modules.map((id) => ({
      id,
      access: writeModules.includes(id) ? ("READ_AND_WRITE" as const) : ("READ_ONLY" as const),
    })),
    expired: token.expiresAt <= new Date(),
  };
}

function toGraphql(ended: StoredEndedAgentConnection | null) {
  return ended && { ...ended, reason: toEnum(ended.reason) };
}
