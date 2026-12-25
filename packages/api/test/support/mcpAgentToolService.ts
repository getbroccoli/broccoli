import express from "express";
import { onTestFinished } from "vitest";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";

import { agentSecurityResolver } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { createModuleOptionsService } from "../../src/core/moduleOptions";
import { employeeDirectory } from "../../src/modules/employees";
import { createMcpAgentToolService } from "../../src/modules/mcpAgents";
import { mcpAgentRouter, type ModuleToolPart } from "../../src/modules/mcpAgents/mcp";
import { agentActivityService } from "./agentActivityService";
import { agentConnectionService } from "./agentConnectionService";
import { agentTokenService } from "./agentTokenService";
import { calendarDate } from "./calendarDate";
import { startSimpleHttpServer } from "./simpleHttpServer";
import { noAgentOperations } from "./noAgentOperations";
import { taskService } from "./taskService";
import type { TestSeed } from "./testSeed";
import { testTransactor } from "./testTransactor";

/** The MCP people and task tools on the test date. */
export function mcpAgentToolService(
  orm: Orm,
  {
    today = () => calendarDate("2026-11-26"),
    transact = testTransactor(orm),
    tasks = taskService(orm, { transact }),
  } = {},
) {
  return createMcpAgentToolService({
    orm,
    transact,
    logger: createLogger("silent"),
    today,
    tasks,
    moduleOptions: createModuleOptionsService({
      orm,
      transact,
      logger: createLogger("silent"),
      declarations: () => new Map(),
    }),
  });
}

/** The MCP router on a real server, with a token check that knows no OAuth and the module parts given. */
export async function startAgentMcpServer(orm: Orm, toolParts: readonly ModuleToolPart[]) {
  const resolver = agentSecurityResolver(
    { current: () => Promise.resolve(null) },
    orm,
    { directory: employeeDirectory(orm), profiles: PERMISSION_PROFILES },
    { connections: agentConnectionService(orm), tokens: agentTokenService(orm) },
  );
  const router = mcpAgentRouter(() => Promise.resolve("https://broccoli.example"), resolver, {
    tools: mcpAgentToolService(orm),
    toolParts,
    operations: noAgentOperations,
    activity: agentActivityService(orm),
    logger: createLogger("silent"),
  });
  const server = await startSimpleHttpServer(express().use("/api", router));
  onTestFinished(server.stop);
  return server;
}

/** A seeded owner's agent token for `modules`, on the MCP router serving `toolParts`. */
export async function ownerAgent(
  orm: Orm,
  seed: TestSeed,
  modules: string[],
  toolParts: readonly ModuleToolPart[],
) {
  const owner = await seed.owner();
  const { secret } = await seed.agentToken({ userId: owner.user!.userId, modules });
  return { api: await startAgentMcpServer(orm, toolParts), secret, owner };
}
