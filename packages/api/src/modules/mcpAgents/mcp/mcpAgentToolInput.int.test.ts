import { z } from "zod";
import { z as z3 } from "zod/v3";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";

import {
  callMcpTool,
  expect,
  expectUnsupportedArguments,
  ownerAgent,
  test,
  toolResultOf,
} from "#test/support";

test("a module tool registered with a Zod 3 field map answers valid input and rejects an unsupported argument", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: zod3ArgumentPart(calls) }],
  );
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
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: zod3ArgumentPart(calls) }],
  );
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

test("a module tool that replaces its input schema rejects unsupported arguments after the update", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: updatedSchemaPart(calls) }],
  );
  const refused = await callMcpTool(api, secret, "replaced_schema", {
    status: "open",
    statuz: "done",
  });

  expectUnsupportedArguments(
    await toolResultOf(refused),
    "replaced_schema",
    ["statuz"],
    ["open", "done"],
  );
  expect(calls).toEqual([]);
  const valid = await callMcpTool(api, secret, "replaced_schema", { status: "open" });
  expect(await toolResultOf(valid)).toMatchObject({
    structuredContent: { received: { status: "open" } },
  });
  expect(calls).toEqual([{ status: "open" }]);
});

test("a module tool that gets an input schema after registering without one receives its arguments", async ({
  orm,
  seed,
}) => {
  const calls: unknown[] = [];
  const { api, secret } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: updatedSchemaPart(calls) }],
  );
  const response = await callMcpTool(api, secret, "updated_empty_schema", {
    status: "open",
  });

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { received: { status: "open" } },
  });
  expect(calls).toEqual([{ status: "open" }]);
});

function zod3ArgumentPart(calls: unknown[]): AgentToolPart {
  return {
    scopes: {
      zod3_fields: { scope: "broccoli:read" },
      zod3_object: { scope: "broccoli:read" },
    },
    register: (server, _ctx, run) => {
      server.registerTool("zod3_fields", { inputSchema: { search: z3.string() } }, (input) =>
        run({
          tool: "zod3_fields",
          answer: () => {
            calls.push(input);
            return Promise.resolve({ received: input });
          },
        }),
      );
      server.registerTool(
        "zod3_object",
        { inputSchema: z3.object({ search: z3.string() }) },
        (input) =>
          run({
            tool: "zod3_object",
            answer: () => {
              calls.push(input);
              return Promise.resolve({ received: input });
            },
          }),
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
        { inputSchema: { status: z.string() } },
        (input) =>
          run({
            tool: "replaced_schema",
            answer: () => {
              calls.push(input);
              return Promise.resolve({ received: input });
            },
          }),
      );
      replaced.update({ paramsSchema: { status: z.string() } });
      const fromEmpty = server.registerTool("updated_empty_schema", {}, (input: unknown) =>
        run({
          tool: "updated_empty_schema",
          answer: () => {
            calls.push(input);
            return Promise.resolve({ received: input });
          },
        }),
      );
      fromEmpty.update({ paramsSchema: { status: z.string() } });
    },
  };
}
