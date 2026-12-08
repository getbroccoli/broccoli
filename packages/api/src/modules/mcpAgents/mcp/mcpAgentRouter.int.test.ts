import express from "express";
import { onTestFinished } from "vitest";
import { PERMISSION_PROFILES } from "@broccoli/sdk/security";
import type { AgentToolPart } from "@broccoli/sdk/agents";
import type { Orm } from "@broccoli/sdk/db";

import {
  agentActivityService,
  agentConnectionService,
  agentTokenService,
  callMcpMethod,
  callMcpTool,
  createLogger,
  employeeDirectory,
  expect,
  mcpAgentToolService,
  startSimpleHttpServer,
  test,
} from "#test/support";
import { agentSecurityResolver } from "../../../core/agentAccess";
import { agentActivity } from "../../../core/agentAccess/db";
import { mcpAgentRouter } from "./mcpAgentRouter";

const EVERY_AREA = [
  "employees",
  "tasks",
  "moduleOptions",
  "sandboxes",
  "acme.example",
  "acme.other",
];

test("a token refused a tool outside its areas gets 403 and the call is recorded", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { id, secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "find_people", { query: "Ben" });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
  expect(await orm.select().from(agentActivity)).toMatchObject([
    { userId: sam.id, tool: "find_people", outcome: "refused_by_broccoli", agentTokenId: id },
  ]);
});

test("a token refused another module's tool gets 403", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "other_ping");

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach acme.other.",
  });
});

test("a token calls a tool of its area", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "acme_ping");

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    result: { structuredContent: { pong: "acme_ping" } },
  });
});

test("a token lists only its areas' tools, who_am_i and the module guide", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpMethod(api, secret, "tools/list");

  expect(await toolNamesOf(response)).toEqual(["acme_ping", "sandbox_module_guide", "who_am_i"]);
});

test("a token with every area never lists the approval tools", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: EVERY_AREA });
  const api = await serve(orm);

  const response = await callMcpMethod(api, secret, "tools/list");

  const names = await toolNamesOf(response);
  expect(names).not.toContain("show_approval");
  expect(names).not.toContain("decide_approval");
});

test("a token with every area is refused deciding an approval", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: EVERY_AREA });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "decide_approval", {
    taskId: "019af3c2-7e10-7c4a-9d2e-5b8f0a1c2d3e",
    decision: "approve",
  });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token cannot use decide_approval.",
  });
});

/** The MCP router on a real server, with a token check that knows no OAuth. */
async function serve(orm: Orm) {
  const resolver = agentSecurityResolver(
    { current: () => Promise.resolve(null) },
    orm,
    { directory: employeeDirectory(orm), profiles: PERMISSION_PROFILES },
    agentConnectionService(orm),
    agentTokenService(orm),
  );
  const router = mcpAgentRouter(() => Promise.resolve("https://broccoli.example"), resolver, {
    tools: mcpAgentToolService(orm),
    toolParts: [
      { module: "acme.example", part: pingPart("acme_ping") },
      { module: "acme.other", part: pingPart("other_ping") },
    ],
    activity: agentActivityService(orm),
    logger: createLogger("silent"),
  });
  const server = await startSimpleHttpServer(express().use("/api", router));
  onTestFinished(server.stop);
  return server;
}

function pingPart(tool: string): AgentToolPart {
  return {
    scopes: { [tool]: { scope: "broccoli:read" } },
    register: (server, _ctx, run) =>
      server.registerTool(tool, {}, () =>
        run({ tool, answer: () => Promise.resolve({ pong: tool }) }),
      ),
  };
}

async function toolNamesOf(response: Response): Promise<string[]> {
  const { result } = (await response.json()) as { result: { tools: { name: string }[] } };
  return result.tools.map(({ name }) => name).sort();
}
