import assert from "node:assert/strict";
import express from "express";
import { buildSchema } from "graphql";
import { onTestFinished } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { agentSecurityResolver } from "../../src/core/agentAccess";
import type { FileOperation } from "../../src/core/files";
import { createLogger } from "../../src/core/logger";
import { employeeDirectory } from "../../src/modules/employees";
import { createAgentFileLinkService } from "../../src/modules/mcpAgents/app";
import { createAgentOperations, mcpAgentRouter } from "../../src/modules/mcpAgents/mcp";
import { agentActivityService } from "./agentActivityService";
import { callMcpTool, toolResultOf } from "./agentClient";
import { agentConnectionService } from "./agentConnectionService";
import { agentTokenService } from "./agentTokenService";
import { mcpAgentToolService } from "./mcpAgentToolService";
import { noAppPages } from "./noAgentOperations";
import { WRITE_SCOPES } from "./seedAgentConnection";
import { startSimpleHttpServer } from "./simpleHttpServer";
import type { TestSeed } from "./testSeed";

/**
 * An owner's connected agent on the real MCP and file link routes, serving `operations`. Any
 * bearer token calls the tools as this connection; a link's ticket is checked as in production.
 */
export async function connectedFileAgent(
  orm: Orm,
  seed: TestSeed,
  operations: readonly FileOperation[],
  { scopes = WRITE_SCOPES, clock }: { scopes?: string[]; clock?: () => Date } = {},
) {
  const { userId } = (await seed.owner()).user!;
  const connection = { userId, ...(await seed.agentConnection({ userId, scopes })) };
  const resolver = agentSecurityResolver(
    { current: () => Promise.resolve(null) },
    orm,
    { directory: employeeDirectory(orm), profiles: PERMISSION_PROFILES },
    { connections: agentConnectionService(orm), tokens: agentTokenService(orm) },
  );
  const links = createAgentFileLinkService({
    orm,
    uploadKey: () => Promise.resolve("11".repeat(32)),
    clock,
  });
  const router = mcpAgentRouter(
    () => Promise.resolve("https://broccoli.example"),
    { ...resolver, ofToken: () => resolver.ofConnection(connection) },
    {
      tools: mcpAgentToolService(orm),
      toolParts: [],
      operations: createAgentOperations(NO_GRAPHQL, noAppPages, {
        operations,
        links,
        recordTypes: {},
      }),
      activity: agentActivityService(orm),
      logger: createLogger("silent"),
    },
  );
  const server = await startSimpleHttpServer(express().use("/api", router));
  onTestFinished(server.stop);
  return {
    ...connection,
    url: server.url,
    call: async (tool: "run_read" | "run_write", input: Record<string, unknown>) =>
      toolResultOf(await callMcpTool(server, "any-token", tool, input)),
    /** Asks for the operation's link; returns the ticket from its command. */
    ticketFor: async (tool: "run_read" | "run_write", input: Record<string, unknown>) =>
      ticketOf(await toolResultOf(await callMcpTool(server, "any-token", tool, input))),
    /** Uses a link as its command does. */
    useLink: (ticket: string, body?: RequestInit["body"], headers: Record<string, string> = {}) =>
      sendToLink(server.url, ticket, body, headers),
  };
}

/** The ticket in the command of a tool answer's link. */
export function ticketOf(result: { structuredContent?: unknown }): string {
  const { link } = (result.structuredContent ?? {}) as { link?: { command: string } };
  const ticket = /Bearer %s\\n' '([^']+)'/.exec(link?.command ?? "")?.[1];
  assert(ticket, `The answer has no link: ${JSON.stringify(result)}`);
  return ticket;
}

export function sendToLink(
  url: string,
  ticket: string,
  body?: RequestInit["body"],
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${url}/api/agent-files`, {
    method: "POST",
    headers: { authorization: `Bearer ${ticket}`, ...headers },
    body,
  });
}

const NO_GRAPHQL = {
  schema: buildSchema("type Query { unused: Boolean }"),
  execute: () => Promise.reject(new Error("There is no GraphQL API")),
};
