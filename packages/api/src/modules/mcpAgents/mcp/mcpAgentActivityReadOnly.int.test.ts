import type { AgentToolPart } from "@getbroccoli/sdk/agents";

import {
  agentActivityOf,
  callMcpTool,
  expect,
  ownerAgent,
  test,
  toolResultOf,
} from "#test/support";

test.for([
  { name: "readOnlyHint true", annotations: { readOnlyHint: true }, readOnly: true },
  { name: "readOnlyHint false", annotations: { readOnlyHint: false }, readOnly: false },
  { name: "no annotations", annotations: undefined, readOnly: false },
] as const)(
  "records a module tool with $name as readOnly $readOnly",
  async ({ annotations, readOnly }, { orm, seed }) => {
    const tool = "ping";
    const { api, secret, owner } = await ownerAgent(
      orm,
      seed,
      ["acme.example"],
      [{ module: "acme.example", part: pingPart(tool, annotations) }],
    );

    const response = await callMcpTool(api, secret, tool);

    expect(response.status).toBe(200);
    const activity = await agentActivityOf(orm, owner.user!.userId);
    expect(activity).toHaveLength(1);
    expect(activity[0]).toMatchObject({
      tool,
      outcome: "answered_by_broccoli",
      readOnly,
    });
  },
);

test("records the registered tool's hint when a handler passes another tool name to run", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: pingPart("write_ping", undefined, "who_am_i") }],
  );

  const response = await callMcpTool(api, secret, "write_ping");

  expect(response.status).toBe(200);
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "write_ping",
    outcome: "answered_by_broccoli",
    readOnly: false,
  });
});

test("records the updated hint and answer when a registration updates its annotations and callback", async ({
  orm,
  seed,
}) => {
  const tool = "update_ping";
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: updatePingPart(tool) }],
  );

  const response = await callMcpTool(api, secret, tool);

  expect(response.status).toBe(200);
  expect(await toolResultOf(response)).toMatchObject({
    structuredContent: { pong: "updated" },
  });
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool,
    outcome: "answered_by_broccoli",
    readOnly: false,
  });
});

function pingPart(
  tool: string,
  annotations?: { readOnlyHint: boolean },
  runTool = tool,
): AgentToolPart {
  return {
    scopes: { [tool]: { scope: "broccoli:read" } },
    register: (server, _ctx, run) =>
      server.registerTool(tool, annotations ? { annotations } : {}, () =>
        run({ tool: runTool, answer: () => Promise.resolve({ pong: runTool }) }),
      ),
  };
}

function updatePingPart(tool: string): AgentToolPart {
  return {
    scopes: { [tool]: { scope: "broccoli:read" } },
    register: (server, _ctx, run) => {
      const handle = server.registerTool(tool, { annotations: { readOnlyHint: true } }, () =>
        run({ tool, answer: () => Promise.resolve({ pong: "initial" }) }),
      );
      handle.update({
        annotations: { readOnlyHint: false },
        callback: () => run({ tool, answer: () => Promise.resolve({ pong: "updated" }) }),
      });
    },
  };
}
