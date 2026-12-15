import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { z } from "zod";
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

test("a module tool registered with a Zod 4 union schema answers either branch and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "wrapped_union", {
    a: "private-value",
    bogus: "secret-value",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "wrapped_union",
    ["bogus"],
    ["private-value", "secret-value"],
  );
  expect(calls).toEqual([]);
  const first = await callMcpTool(api, secret, "wrapped_union", { a: "valid" });
  const second = await callMcpTool(api, secret, "wrapped_union", { b: "other" });
  expect(await toolResultOf(first)).toMatchObject({
    structuredContent: { received: { a: "valid" } },
  });
  expect(await toolResultOf(second)).toMatchObject({
    structuredContent: { received: { b: "other" } },
  });
  expect(calls).toEqual([{ a: "valid" }, { b: "other" }]);
});

test("a module tool registered with a Zod 4 intersection schema answers both fields and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "wrapped_intersection", {
    a: "alpha",
    b: "beta",
    bogus: "secret-value",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "wrapped_intersection",
    ["bogus"],
    ["alpha", "beta", "secret-value"],
  );
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "wrapped_intersection", { a: "alpha", b: "beta" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { a: "alpha", b: "beta" } },
  });
  expect(calls).toEqual([{ a: "alpha", b: "beta" }]);
});

test("a module tool registered with a Zod 4 readonly schema answers valid input and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "wrapped_readonly", {
    a: "private-value",
    bogus: "secret-value",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "wrapped_readonly",
    ["bogus"],
    ["private-value", "secret-value"],
  );
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "wrapped_readonly", { a: "valid" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { a: "valid" } },
  });
  expect(calls).toEqual([{ a: "valid" }]);
});

test("a module tool registered with a Zod 4 transform schema answers its transformed output and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "wrapped_transform", {
    a: "private-value",
    bogus: "secret-value",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "wrapped_transform",
    ["bogus"],
    ["private-value", "secret-value"],
  );
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "wrapped_transform", { a: "valid" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { a: "valid", tag: "transformed" } },
  });
  expect(calls).toEqual([{ a: "valid", tag: "transformed" }]);
});

test("a module tool registered with a Zod 4 pipe schema answers valid input and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const refused = await callMcpTool(api, secret, "wrapped_pipe", {
    a: "private-value",
    bogus: "secret-value",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "wrapped_pipe",
    ["bogus"],
    ["private-value", "secret-value"],
  );
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "wrapped_pipe", { a: "valid" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { a: "valid" } },
  });
  expect(calls).toEqual([{ a: "valid" }]);
});

test("a Zod 4 union with an open object branch passes extra arguments to the handler", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const response = await callMcpTool(api, secret, "wrapped_open_union", {
    a: "valid",
    extra: "kept",
  });

  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { received: { a: "valid", extra: "kept" } },
  });
  expect(calls).toEqual([{ a: "valid", extra: "kept" }]);
});

test("a Zod 4 intersection with an open object branch passes extra arguments to the handler", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart(calls));
  const response = await callMcpTool(api, secret, "wrapped_open_intersection", {
    a: "valid",
    b: "beta",
    extra: "kept",
  });

  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { received: { a: "valid", b: "beta", extra: "kept" } },
  });
  expect(calls).toEqual([{ a: "valid", b: "beta", extra: "kept" }]);
});

test("tools/list advertises each closed Zod 4 wrapper as a closed object schema", async ({
  orm,
  seed,
}) => {
  const { api, secret } = await ownerWithPart(orm, seed, wrappedSchemaPart([]));
  const response = await callMcpMethod(api, secret, "tools/list");
  const { result } = (await response.json()) as {
    result: { tools: { name: string; inputSchema: Record<string, unknown> }[] };
  };
  const schemas = new Map(result.tools.map(({ name, inputSchema }) => [name, inputSchema]));

  for (const name of ["wrapped_readonly", "wrapped_transform", "wrapped_pipe"]) {
    expect(schemas.get(name)).toMatchObject({
      type: "object",
      properties: { a: { type: "string" } },
      additionalProperties: false,
    });
  }
  expect(schemas.get("wrapped_intersection")).toMatchObject({
    type: "object",
    properties: { a: { type: "string" }, b: { type: "string" } },
    additionalProperties: false,
  });
  expect(schemas.get("wrapped_union")).toMatchObject({ type: "object" });
});

type ToolInput = ZodRawShapeCompat | AnySchema;

function wrappedSchemaPart(calls: unknown[]): AgentToolPart {
  return {
    scopes: {
      wrapped_union: { scope: "broccoli:read" },
      wrapped_intersection: { scope: "broccoli:read" },
      wrapped_readonly: { scope: "broccoli:read" },
      wrapped_transform: { scope: "broccoli:read" },
      wrapped_pipe: { scope: "broccoli:read" },
      wrapped_open_union: { scope: "broccoli:read" },
      wrapped_open_intersection: { scope: "broccoli:read" },
    },
    register: (server, _ctx, run) => {
      const echo = (name: string, inputSchema: ToolInput) =>
        server.registerTool(name, { inputSchema }, (input: unknown) =>
          run({
            tool: name,
            answer: () => recordAnswer(calls, input),
          }),
        );
      echo("wrapped_union", z.union([z.object({ a: z.string() }), z.object({ b: z.string() })]));
      echo(
        "wrapped_intersection",
        z.intersection(z.object({ a: z.string() }), z.object({ b: z.string() })),
      );
      echo("wrapped_readonly", z.object({ a: z.string() }).readonly());
      echo(
        "wrapped_transform",
        z.object({ a: z.string() }).transform((input) => ({ ...input, tag: "transformed" })),
      );
      echo("wrapped_pipe", z.object({ a: z.string() }).pipe(z.object({ a: z.string() })));
      echo(
        "wrapped_open_union",
        z.union([z.object({ a: z.string() }).passthrough(), z.object({ b: z.string() })]),
      );
      echo(
        "wrapped_open_intersection",
        z.intersection(z.object({ a: z.string() }), z.object({ b: z.string() }).passthrough()),
      );
    },
  };
}

async function ownerWithPart(orm: Orm, seed: TestSeed, part: AgentToolPart) {
  return ownerAgent(orm, seed, ["acme.example"], [{ module: "acme.example", part }]);
}

function recordAnswer(calls: unknown[], input: unknown) {
  calls.push(input);
  return Promise.resolve({ received: input });
}
