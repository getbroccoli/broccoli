import express from "express";
import { onTestFinished } from "vitest";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  agentActivityOf,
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
  type TestSeed,
} from "#test/support";
import { agentSecurityResolver } from "../../../core/agentAccess";
import { mcpAgentRouter } from "./mcpAgentRouter";
import type { ModuleToolPart } from "./mcpAgentTools";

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

  const response = await callMcpTool(api, secret, "find_people", { search: "Ben" });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
  expect(await agentActivityOf(orm, sam.id)).toMatchObject([
    { tool: "find_people", outcome: "refused_by_broccoli", agentTokenId: id },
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

test("a token lists only its areas' tools and shared tools", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpMethod(api, secret, "tools/list");

  expect(await toolNamesOf(response)).toEqual([
    "acme_ping",
    "list_labels",
    "sandbox_module_guide",
    "who_am_i",
  ]);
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

test("a person's 121st call within a minute is refused with the wait", async ({ orm, seed }) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);
  for (let call = 0; call < 120; call++) {
    expect((await callMcpMethod(api, secret, "tools/list")).status).toBe(200);
  }

  const refused = await callMcpMethod(api, secret, "tools/list");

  expect(refused.status).toBe(429);
  expect(Number(refused.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
  const answer = (await refused.json()) as {
    jsonrpc: string;
    error: { code: number; data: { reason: string; retryAfterSeconds: number } };
    id: number;
  };
  expect(answer).toMatchObject({
    jsonrpc: "2.0",
    error: { code: -32000, data: { reason: "RATE_LIMITED" } },
    id: 1,
  });
  expect(answer.error.data.retryAfterSeconds).toBeGreaterThanOrEqual(1);
});

test("find_people rejects an unsupported filter and still answers a valid search", async ({
  orm,
  seed,
}) => {
  await seed.employee({ firstName: "Dana" });
  const { api, secret } = await ownerAgent(orm, seed, ["employees"]);
  const refused = await callMcpTool(api, secret, "find_people", { statuz: "done" });
  const found = await callMcpTool(api, secret, "find_people", { search: "Dana" });

  expect(refused.status).toBe(200);
  expectInputError(await toolResultOf(refused), unsupportedText("find_people", "statuz"));
  expect(found.status).toBe(200);
  expect(await toolResultOf(found)).toMatchObject({
    structuredContent: { people: [{ firstName: "Dana" }] },
  });
});

test("who_am_i accepts an empty or omitted argument object and rejects any field", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);
  const empty = await callMcpTool(api, secret, "who_am_i");
  const omitted = await callMcpMethod(api, secret, "tools/call", { name: "who_am_i" });
  const refused = await callMcpTool(api, secret, "who_am_i", { statuz: "done" });

  expect(await toolResultOf(empty)).toMatchObject({
    structuredContent: { email: "sam@example.com" },
  });
  expect(await toolResultOf(omitted)).toMatchObject({
    structuredContent: { email: "sam@example.com" },
  });
  expectInputError(await toolResultOf(refused), unsupportedText("who_am_i", "statuz"));
});

test("a refused invalid-argument call records one activity row and a valid call one answered", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(orm, seed, ["employees"]);
  const userId = owner.user!.userId;
  await callMcpTool(api, secret, "find_people", { statuz: "done" });

  const refused = await agentActivityOf(orm, userId);
  expect(refused).toHaveLength(1);
  expect(refused[0]).toMatchObject({
    tool: "find_people",
    outcome: "refused_by_broccoli",
    resultCount: null,
  });

  await callMcpTool(api, secret, "find_people", { search: "Nobody" });
  const answered = await agentActivityOf(orm, userId);
  expect(answered).toHaveLength(2);
  expect(answered[0]).toMatchObject({
    tool: "find_people",
    outcome: "answered_by_broccoli",
    resultCount: 0,
  });
});

test("a token outside an area is refused despite an unsupported argument", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "find_people", { statuz: "done" });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
});

test("an unknown tool with an unsupported argument keeps the unknown-tool error", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "missing_tool", { statuz: "done" });
  const result = await toolResultOf(response);

  expect(response.status).toBe(200);
  expect(result.isError).toBe(true);
  expect(result.content?.[0]?.text).toContain("Tool missing_tool not found");
  expect(result.content?.[0]?.text).not.toContain("Unsupported argument");
});

/** The MCP router on a real server, with a token check that knows no OAuth. */
async function serve(orm: Orm, extraParts: ModuleToolPart[] = []) {
  const resolver = agentSecurityResolver(
    { current: () => Promise.resolve(null) },
    orm,
    { directory: employeeDirectory(orm), profiles: PERMISSION_PROFILES },
    { connections: agentConnectionService(orm), tokens: agentTokenService(orm) },
  );
  const router = mcpAgentRouter(() => Promise.resolve("https://broccoli.example"), resolver, {
    tools: mcpAgentToolService(orm),
    toolParts: [
      { module: "acme.example", part: pingPart("acme_ping") },
      { module: "acme.other", part: pingPart("other_ping") },
      ...extraParts,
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

async function ownerAgent(
  orm: Orm,
  seed: TestSeed,
  modules: string[],
  extraParts: ModuleToolPart[] = [],
) {
  const owner = await seed.owner();
  const { secret } = await seed.agentToken({ userId: owner.user!.userId, modules });
  return { api: await serve(orm, extraParts), secret, owner };
}

interface ToolResult {
  isError?: boolean;
  content?: { type: string; text: string }[];
  structuredContent?: unknown;
}

async function toolResultOf(response: Response): Promise<ToolResult> {
  const { result } = (await response.json()) as { result: ToolResult };
  return result;
}

function expectInputError(result: ToolResult, text: string) {
  expect(result).toMatchObject({ isError: true, content: [{ type: "text", text }] });
  expect(result.structuredContent).toBeUndefined();
}

function unsupportedText(tool: string, ...fields: string[]) {
  const names = fields.map((field) => `"${field}"`).join(", ");
  const kind = fields.length === 1 ? "argument" : "arguments";
  return `MCP error -32602: Input validation error: Invalid arguments for tool ${tool}: Unsupported ${kind} for ${tool}: ${names}. Call tools/list to see the input schema.`;
}
