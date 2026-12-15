import express from "express";
import { onTestFinished } from "vitest";
import { z } from "zod";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  agentActivityService,
  agentConnectionService,
  agentTokenService,
  callMcpMethod,
  callMcpTool,
  createLogger,
  employeeDirectory,
  expect,
  labelServices,
  mcpAgentToolService,
  startSimpleHttpServer,
  test,
  type TestSeed,
} from "#test/support";
import { agentSecurityResolver } from "../../../core/agentAccess";
import { mcpAgentRouter } from "./mcpAgentRouter";
import type { ModuleToolPart } from "./mcpAgentTools";

test("a module tool rejects unsupported arguments beside valid ones and answers valid input", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: argumentPart(orm) }],
  );
  const single = await callMcpTool(api, secret, "status_records", {
    status: "open",
    statuz: "done",
  });
  const several = await callMcpTool(api, secret, "status_records", {
    statuz: "done",
    status: "open",
    bogus: "value",
  });
  const valid = await callMcpTool(api, secret, "status_records", { status: "open" });

  expect(single.status).toBe(200);
  expectInputError(await toolResultOf(single), unsupportedText("status_records", "statuz"));
  expectInputError(
    await toolResultOf(several),
    unsupportedText("status_records", "statuz", "bogus"),
  );
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { records: [{ status: "open" }] },
  });
});

test("a module tool preserves optional, defaulted, nullable, nested and record inputs", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: argumentPart(orm) }],
  );
  const response = await callMcpTool(api, secret, "echo_input", {
    status: "open",
    note: null,
    nested: { labels: ["Urgent", "Bug"] },
    filters: { team: "Design", priority: "High" },
  });

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: {
      received: {
        status: "open",
        limit: 7,
        note: null,
        nested: { labels: ["Urgent", "Bug"] },
        filters: { team: "Design", priority: "High" },
      },
    },
  });
});

test("a module tool whose input is an open dictionary accepts arbitrary keys", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: argumentPart(orm) }],
  );
  const response = await callMcpTool(api, secret, "echo_open", {
    statuz: "done",
    anything: "value",
  });

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { received: { statuz: "done", anything: "value" } },
  });
});

test("a mixed valid and unsupported module write leaves the record unchanged", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: argumentPart(orm) }],
  );
  const { labels } = labelServices(orm);
  const label = await labels.create(owner, { name: "Original" });
  const refused = await callMcpTool(api, secret, "rename_label", {
    labelId: label.id,
    name: "Changed",
    statuz: "done",
  });

  expectInputError(await toolResultOf(refused), unsupportedText("rename_label", "statuz"));
  expect((await labels.list(owner, {})).find(({ id }) => id === label.id)?.name).toBe("Original");
  const valid = await callMcpTool(api, secret, "rename_label", {
    labelId: label.id,
    name: "Changed",
  });
  expect(await toolResultOf(valid)).toMatchObject({ structuredContent: { name: "Changed" } });
  expect((await labels.list(owner, {})).find(({ id }) => id === label.id)?.name).toBe("Changed");
});

test("tools/list marks a closed input schema closed and an open dictionary open", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: argumentPart(orm) }],
  );
  const schemas = await inputSchemasOf(await callMcpMethod(api, secret, "tools/list"));

  expect(schemas.status_records).toMatchObject({
    type: "object",
    additionalProperties: false,
  });
  expect(schemas.echo_open).not.toMatchObject({ additionalProperties: false });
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

function argumentPart(orm: Orm): AgentToolPart {
  const labels = labelServices(orm).labels;
  return {
    scopes: {
      status_records: { scope: "broccoli:read" },
      echo_input: { scope: "broccoli:read" },
      echo_open: { scope: "broccoli:read" },
      rename_label: { scope: "broccoli:write" },
    },
    register: (server, ctx, run) => {
      server.registerTool(
        "status_records",
        { inputSchema: { status: z.enum(["open", "done"]).optional() } },
        (input) =>
          run({
            tool: "status_records",
            answer: () => Promise.resolve({ records: [{ status: input.status ?? "all" }] }),
          }),
      );
      server.registerTool(
        "echo_input",
        {
          inputSchema: {
            status: z.enum(["open", "done"]).optional(),
            limit: z.number().default(7),
            note: z.string().nullable().optional(),
            nested: z.object({ labels: z.array(z.string()) }),
            filters: z.record(z.string(), z.string()).optional(),
          },
        },
        (input) => run({ tool: "echo_input", answer: () => Promise.resolve({ received: input }) }),
      );
      server.registerTool("echo_open", { inputSchema: z.record(z.string(), z.string()) }, (input) =>
        run({ tool: "echo_open", answer: () => Promise.resolve({ received: input }) }),
      );
      server.registerTool(
        "rename_label",
        { inputSchema: { labelId: z.string(), name: z.string() } },
        (input) =>
          run({
            tool: "rename_label",
            answer: async () => {
              const renamed = await labels.update(ctx, { id: input.labelId, name: input.name });
              return { name: renamed.name };
            },
          }),
      );
    },
  };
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

async function inputSchemasOf(
  response: Response,
): Promise<Record<string, Record<string, unknown>>> {
  const { result } = (await response.json()) as {
    result: { tools: { name: string; inputSchema: Record<string, unknown> }[] };
  };
  return Object.fromEntries(result.tools.map((tool) => [tool.name, tool.inputSchema]));
}
