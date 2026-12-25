import { expect, test } from "vitest";
import { z } from "zod";

import type { SecurityContext } from "../security";
import { agentTool, agentToolPart } from "./agentTools";

const ctx = { user: null } as unknown as SecurityContext;
const origin = "https://broccoli.example.com";

test("gives each tool its scope and registers it as described", () => {
  const { part, registered } = toolbox();

  expect(part.scopes).toEqual({
    fleet_list: { scope: "broccoli:read" },
    fleet_rename: { scope: "broccoli:write" },
  });
  expect(registered.fleet_list!.definition).toMatchObject({
    title: "List vans",
    description: "Every van.",
  });
});

test("answers as the caller, with the input and where the call came from", async () => {
  const { registered } = toolbox();

  expect(await registered.fleet_rename!.call({ name: "Van 7" })).toEqual({
    tool: "fleet_rename",
    answer: { ctx, input: { name: "Van 7" }, origin },
    count: undefined,
  });
});

test("counts the records of a tool that takes no input, and hands it none", async () => {
  const { registered } = toolbox();

  expect(await registered.fleet_list!.call({ requestId: 1 })).toEqual({
    tool: "fleet_list",
    answer: { vans: ["Van 1", "Van 2"], input: undefined },
    count: 2,
  });
});

/** A part of two tools, registered on a server that keeps what it is given. */
function toolbox() {
  const part = agentToolPart({
    tools: [
      agentTool({
        name: "fleet_list",
        scope: "broccoli:read",
        title: "List vans",
        description: "Every van.",
        answer: (_ctx, input) => Promise.resolve({ vans: ["Van 1", "Van 2"], input }),
        countOf: ({ vans }) => vans.length,
      }),
      agentTool({
        name: "fleet_rename",
        scope: "broccoli:write",
        title: "Rename a van",
        description: "Gives a van another name.",
        inputSchema: { name: z.string() },
        answer: (caller, input, call) =>
          Promise.resolve({ ctx: caller, input, origin: call.origin }),
      }),
    ],
  });
  const registered: Record<
    string,
    { definition: unknown; call: (input: unknown) => Promise<unknown> }
  > = {};
  part.register(
    {
      registerTool: (
        name: string,
        definition: unknown,
        call: (input: unknown) => Promise<unknown>,
      ) => {
        registered[name] = { definition, call };
      },
    } as never,
    ctx,
    (async ({ tool, answer, countOf }: AnyCall) => {
      const value = await answer();
      return { tool, answer: value, count: countOf?.(value) };
    }) as never,
    { origin },
  );
  return { part, registered };
}

interface AnyCall {
  tool: string;
  answer: () => Promise<unknown>;
  countOf?: (value: unknown) => number;
}
