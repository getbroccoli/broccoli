import { z } from "zod";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  agentActivityOf,
  callMcpMethod,
  callMcpTool,
  expect,
  expectUnsupportedArguments,
  ownerAgent,
  startAgentMcpServer,
  test,
  toolResultOf,
} from "#test/support";
import type { ModuleToolPart } from "./mcpAgentTools";

const EVERY_AREA = [
  "employees",
  "tasks",
  "moduleOptions",
  "sandboxes",
  "acme.example",
  "acme.other",
];

const PING_PARTS: ModuleToolPart[] = [
  { module: "acme.example", part: pingPart("acme_ping") },
  { module: "acme.other", part: pingPart("other_ping") },
];

test("a token refused a tool outside its areas gets 403 and the call is recorded", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { id, secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);

  const response = await callMcpTool(api, secret, "find_people", {
    search: "Ben",
    statuz: "done",
  });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
  expect(await agentActivityOf(orm, sam.id)).toMatchObject([
    {
      tool: "find_people",
      outcome: "refused_by_broccoli",
      agentTokenId: id,
      readOnly: false,
    },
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

test("a person's 121st call within a minute refuses an offered tool with the wait and records it", async ({
  orm,
  seed,
}) => {
  const sam = await seed.user({ email: "sam@example.com" });
  const { secret } = await seed.agentToken({ userId: sam.id, modules: ["acme.example"] });
  const api = await serve(orm);
  for (let call = 0; call < 120; call++) {
    expect((await callMcpMethod(api, secret, "tools/list")).status).toBe(200);
  }

  const refused = await callMcpTool(api, secret, "who_am_i");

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
  const activity = await agentActivityOf(orm, sam.id);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "who_am_i",
    outcome: "refused_by_broccoli",
    resultCount: null,
    readOnly: false,
  });
});

test("find_people answers a person without an email", async ({ orm, seed }) => {
  await seed.employee({ firstName: "Dana", email: null });
  const { api, secret } = await ownerAgent(orm, seed, ["employees"], PING_PARTS);

  const found = await callMcpTool(api, secret, "find_people", { search: "Dana" });

  expect(await toolResultOf(found)).toMatchObject({
    structuredContent: { people: [{ firstName: "Dana", email: null }] },
  });
});

test("find_people rejects an unsupported filter and still answers a valid search", async ({
  orm,
  seed,
}) => {
  await seed.employee({ firstName: "Dana" });
  const { api, secret } = await ownerAgent(orm, seed, ["employees"], PING_PARTS);
  const refused = await callMcpTool(api, secret, "find_people", { statuz: "done" });
  const found = await callMcpTool(api, secret, "find_people", { search: "Dana" });

  expect(refused.status).toBe(200);
  expectUnsupportedArguments(await toolResultOf(refused), "find_people", ["statuz"], ["done"]);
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
  expectUnsupportedArguments(await toolResultOf(refused), "who_am_i", ["statuz"], ["done"]);
});

test("a call with an invalid argument records one mistake and a valid call one answered", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(orm, seed, ["employees"], PING_PARTS);
  const userId = owner.user!.userId;
  await callMcpTool(api, secret, "find_people", { statuz: "done" });

  const refused = await agentActivityOf(orm, userId);
  expect(refused).toHaveLength(1);
  expect(refused[0]).toMatchObject({
    tool: "find_people",
    outcome: "mistake_in_agent_call",
    resultCount: null,
    readOnly: false,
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

test("a tool whose result assembly fails records one failed activity row", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [...PING_PARTS, { module: "acme.example", part: brokenSplitPart() }],
  );
  const response = await callMcpTool(api, secret, "broken_split");

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({ isError: true });
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "broken_split",
    outcome: "failed_in_broccoli",
    resultCount: null,
    readOnly: false,
  });
});

test("a tool whose answer fails its output schema records one failed activity row", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [...PING_PARTS, { module: "acme.example", part: invalidOutputPart() }],
  );
  const response = await callMcpTool(api, secret, "invalid_output");

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({ isError: true });
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "invalid_output",
    outcome: "failed_in_broccoli",
    resultCount: null,
    readOnly: false,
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

/** The MCP router with this suite's ping tools. */
function serve(orm: Orm) {
  return startAgentMcpServer(orm, PING_PARTS);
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

const brokenSplitPart = (): AgentToolPart => ({
  scopes: { broken_split: { scope: "broccoli:read" } },
  register: (server, _ctx, run) =>
    server.registerTool("broken_split", { annotations: { readOnlyHint: true } }, () =>
      run({
        tool: "broken_split",
        answer: () => Promise.resolve({ answer: "ok" }),
        split: () => {
          throw new Error("cannot split");
        },
      }),
    ),
});

const invalidOutputPart = (): AgentToolPart => ({
  scopes: { invalid_output: { scope: "broccoli:read" } },
  register: (server, _ctx, run) =>
    server.registerTool(
      "invalid_output",
      { outputSchema: { ok: z.string() }, annotations: { readOnlyHint: true } },
      () =>
        run({
          tool: "invalid_output",
          answer: () => Promise.resolve({ ok: 123 }),
        }),
    ),
});

async function toolNamesOf(response: Response): Promise<string[]> {
  const { result } = (await response.json()) as { result: { tools: { name: string }[] } };
  return result.tools.map(({ name }) => name).sort();
}
