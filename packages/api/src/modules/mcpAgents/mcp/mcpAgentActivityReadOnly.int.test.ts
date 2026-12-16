import type { AgentToolPart } from "@getbroccoli/sdk/agents";

import { agentActivityOf, callMcpTool, expect, ownerAgent, test } from "#test/support";

test("a module tool with readOnlyHint true records an answered call as read-only", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: pingPart("read_ping", { readOnlyHint: true }) }],
  );

  const response = await callMcpTool(api, secret, "read_ping");

  expect(response.status).toBe(200);
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "read_ping",
    outcome: "answered_by_broccoli",
    readOnly: true,
  });
});

test("a module tool without annotations records an answered call as a change", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: pingPart("plain_ping") }],
  );

  const response = await callMcpTool(api, secret, "plain_ping");

  expect(response.status).toBe(200);
  const activity = await agentActivityOf(orm, owner.user!.userId);
  expect(activity).toHaveLength(1);
  expect(activity[0]).toMatchObject({
    tool: "plain_ping",
    outcome: "answered_by_broccoli",
    readOnly: false,
  });
});

test("a module tool with readOnlyHint false records an answered call as a change", async ({
  orm,
  seed,
}) => {
  const { api, secret, owner } = await ownerAgent(
    orm,
    seed,
    ["acme.example"],
    [{ module: "acme.example", part: pingPart("write_ping", { readOnlyHint: false }) }],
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

function pingPart(tool: string, annotations?: { readOnlyHint: boolean }): AgentToolPart {
  return {
    scopes: { [tool]: { scope: "broccoli:read" } },
    register: (server, _ctx, run) =>
      server.registerTool(tool, annotations ? { annotations } : {}, () =>
        run({ tool, answer: () => Promise.resolve({ pong: tool }) }),
      ),
  };
}
