import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { z } from "zod";
import { z as z3 } from "zod/v3";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  callMcpMethod,
  callMcpTool,
  expect,
  expectUnsupportedArguments,
  ownerAgent,
  test,
  toolResultOf,
  type TestSeed,
} from "#test/support";

test("a module tool registered with a Zod 3 field map answers valid input and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, zod3ArgumentPart(calls));
  const refused = await callMcpTool(api, secret, "zod3_fields", {
    search: "Dana",
    statuz: "x",
  });

  expectUnsupportedArguments(await toolResultOf(refused), "zod3_fields", ["statuz"], ["Dana", "x"]);
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "zod3_fields", { search: "Dana" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { search: "Dana" } },
  });
  expect(calls).toEqual([{ search: "Dana" }]);
});

test("a module tool registered with a Zod 3 object answers valid input and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, zod3ArgumentPart(calls));
  const refused = await callMcpTool(api, secret, "zod3_object", {
    search: "Dana",
    statuz: "x",
  });

  expectUnsupportedArguments(await toolResultOf(refused), "zod3_object", ["statuz"], ["Dana", "x"]);
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "zod3_object", { search: "Dana" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { search: "Dana" } },
  });
  expect(calls).toEqual([{ search: "Dana" }]);
});

test("a refined Zod 3 object validates its refinement and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, zod3ArgumentPart(calls));
  const refused = await callMcpTool(api, secret, "zod3_refined", {
    status: "open",
    statuz: "done",
  });
  const invalid = await callMcpTool(api, secret, "zod3_refined", { status: "" });
  const valid = await callMcpTool(api, secret, "zod3_refined", { status: "open" });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "zod3_refined",
    ["statuz"],
    ["open", "done"],
  );
  expect(await toolResultOf(invalid)).toMatchObject({ isError: true });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { status: "open" } },
  });
  expect(calls).toEqual([{ status: "open" }]);
});

test("an unsupported key beside an invalid declared field echoes no submitted value", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, zod3ArgumentPart(calls));
  const response = await callMcpTool(api, secret, "zod3_choice", {
    status: "private-value",
    statuz: "x",
  });
  const result = await toolResultOf(response);
  const text = result.content?.[0]?.text ?? "";

  expectUnsupportedArguments(result, "zod3_choice", ["statuz"], ["private-value", "x"]);
  for (const value of ["private-value", "x", "status"]) expect(text).not.toContain(value);
  expect(calls).toEqual([]);
});

test("a refined open dictionary validates its entries and still advertises its values", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerWithPart(orm, seed, zod4SchemaPart());
  const accepted = await callMcpTool(api, secret, "zod4_refined_record", { team: "Design" });
  const refused = await callMcpTool(api, secret, "zod4_refined_record", {
    team: "Design",
    priority: "High",
  });
  const schema = await inputSchemaOf(api, secret, "zod4_refined_record");

  expect(await toolResultOf(accepted)).toMatchObject({
    structuredContent: { received: { team: "Design" } },
  });
  expect(await toolResultOf(refused)).toMatchObject({ isError: true });
  expect(schema).toMatchObject({ additionalProperties: { type: "string" } });
});

test("a constrained-key dictionary validates its keys and advertises the key constraint", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerWithPart(orm, seed, zod4SchemaPart());
  const accepted = await callMcpTool(api, secret, "zod4_keyed_record", { ab: "value" });
  const refused = await callMcpTool(api, secret, "zod4_keyed_record", { x: "value" });
  const schema = await inputSchemaOf(api, secret, "zod4_keyed_record");

  expect(await toolResultOf(accepted)).toMatchObject({
    structuredContent: { received: { ab: "value" } },
  });
  expect(await toolResultOf(refused)).toMatchObject({ isError: true });
  expect(schema).toMatchObject({
    propertyNames: { minLength: 2 },
    additionalProperties: { type: "string" },
  });
});

test("a Zod 4 root description survives input closure", async ({ orm, seed }) => {
  const { api, secret } = await ownerWithPart(orm, seed, zod4SchemaPart());
  const refused = await callMcpTool(api, secret, "zod4_described", {
    search: "Dana",
    statuz: "x",
  });
  const schema = await inputSchemaOf(api, secret, "zod4_described");

  expect(schema).toMatchObject({
    description: "Search records by name.",
    additionalProperties: false,
  });
  expectUnsupportedArguments(
    await toolResultOf(refused),
    "zod4_described",
    ["statuz"],
    ["Dana", "x"],
  );
});

test("a module tool that replaces its input schema rejects unsupported arguments after the update", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, updatedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "replaced_schema", {
    status: "open",
    statuz: "done",
  });
  const old = await callMcpTool(api, secret, "replaced_schema", { old: "legacy" });
  const valid = await callMcpTool(api, secret, "replaced_schema", { status: "open" });
  const schema = await inputSchemaOf(api, secret, "replaced_schema");

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "replaced_schema",
    ["statuz"],
    ["open", "done"],
  );
  expectUnsupportedArguments(await toolResultOf(old), "replaced_schema", ["old"], ["legacy"]);
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { status: "open" } },
  });
  expect(schema).toMatchObject({
    properties: { status: { type: "string" } },
    additionalProperties: false,
  });
  expect(schema).not.toHaveProperty("properties.old");
  expect(calls).toEqual([{ status: "open" }]);
});

test("a module tool that gets an input schema after registering without one guards its new input", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, updatedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "updated_empty_schema", {
    status: "open",
    statuz: "done",
  });
  const response = await callMcpTool(api, secret, "updated_empty_schema", {
    status: "open",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "updated_empty_schema",
    ["statuz"],
    ["open", "done"],
  );
  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { received: { status: "open" } },
  });
  expect(calls).toEqual([{ status: "open" }]);
});

type ToolInput = ZodRawShapeCompat | AnySchema;

function zod3ArgumentPart(calls: unknown[]): AgentToolPart {
  return {
    scopes: {
      zod3_fields: { scope: "broccoli:read" },
      zod3_object: { scope: "broccoli:read" },
      zod3_refined: { scope: "broccoli:read" },
      zod3_choice: { scope: "broccoli:read" },
    },
    register: (server, _ctx, run) => {
      const echo = (name: string, inputSchema: ToolInput) =>
        server.registerTool(name, { inputSchema }, (input: unknown) =>
          run({
            tool: name,
            answer: () => recordAnswer(calls, input),
          }),
        );
      echo("zod3_fields", { search: z3.string() });
      echo("zod3_object", z3.object({ search: z3.string() }));
      echo(
        "zod3_refined",
        z3.object({ status: z3.string() }).refine((input) => input.status.length > 0),
      );
      echo("zod3_choice", { status: z3.enum(["open", "done"]) });
    },
  };
}

function zod4SchemaPart(): AgentToolPart {
  return {
    scopes: {
      zod4_refined_record: { scope: "broccoli:read" },
      zod4_keyed_record: { scope: "broccoli:read" },
      zod4_described: { scope: "broccoli:read" },
    },
    register: (server, _ctx, run) => {
      const echo = (name: string, inputSchema: ToolInput) =>
        server.registerTool(name, { inputSchema }, (input: unknown) =>
          run({
            tool: name,
            answer: () => Promise.resolve({ received: input }),
          }),
        );
      echo(
        "zod4_refined_record",
        z.record(z.string(), z.string()).refine((record) => Object.keys(record).length <= 1),
      );
      echo("zod4_keyed_record", z.record(z.string().min(2), z.string()));
      echo(
        "zod4_described",
        z.object({ search: z.string().optional() }).describe("Search records by name."),
      );
    },
  };
}

function updatedSchemaPart(calls: unknown[]): AgentToolPart {
  return {
    scopes: {
      replaced_schema: { scope: "broccoli:read" },
      updated_empty_schema: { scope: "broccoli:read" },
    },
    register: (server, _ctx, run) => {
      const replaced = server.registerTool(
        "replaced_schema",
        { inputSchema: { old: z.string() } },
        (input) =>
          run({
            tool: "replaced_schema",
            answer: () => recordAnswer(calls, input),
          }),
      );
      replaced.update({ paramsSchema: { status: z.string() } });
      const fromEmpty = server.registerTool("updated_empty_schema", {}, (input: unknown) =>
        run({
          tool: "updated_empty_schema",
          answer: () => recordAnswer(calls, input),
        }),
      );
      fromEmpty.update({ paramsSchema: { status: z.string() } });
    },
  };
}

async function ownerWithPart(orm: Orm, seed: TestSeed, part: AgentToolPart) {
  return ownerAgent(orm, seed, ["acme.example"], [{ module: "acme.example", part }]);
}

async function inputSchemaOf(
  api: { url: string },
  secret: string,
  tool: string,
): Promise<Record<string, unknown>> {
  const response = await callMcpMethod(api, secret, "tools/list");
  const { result } = (await response.json()) as {
    result: { tools: { name: string; inputSchema: Record<string, unknown> }[] };
  };
  return result.tools.find(({ name }) => name === tool)!.inputSchema;
}

function recordAnswer(calls: unknown[], input: unknown) {
  calls.push(input);
  return Promise.resolve({ received: input });
}
