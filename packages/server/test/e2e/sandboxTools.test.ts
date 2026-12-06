import { randomUUID } from "node:crypto";
import { selfHostedSlots } from "@broccoli/api";
import {
  callMcpMethod,
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  sandboxAgentTest,
  tempSandboxFolder,
  TEST_OWNER,
  test,
  type TestEnv,
} from "#test/support";

const actions = [
  "sandbox_request_review",
  "sandbox_reset",
  "sandbox_start",
  "sandbox_status",
  "sandbox_stop",
  "sandbox_submit_candidate",
  "sandbox_update",
];

test("only the module guide is offered without an agent slot", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Sandbox developer");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  expect(await sandboxTools(env, accessToken)).toEqual(["sandbox_module_guide"]);
});

test("the upload route is absent without an agent slot", async ({ env }) => {
  expect((await fetch(env.url + "/api/module-packages", { method: "POST" })).status).toBe(404);
});

sandboxAgentTest(
  "a people-only installation offers the module guide and has no package upload route",
  async ({ env, live }) => {
    const sandboxSlots = selfHostedSlots({
      slots: [{ slot: "PEOPLE", slotFolder: await tempSandboxFolder(), port: 0 }],
      release: live.dependencies.release,
      packages: live.dependencies.packages,
      admission: live.dependencies.admission,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    await env.restart({ sandboxSlots });
    const { browser } = await env.signIn(TEST_OWNER);
    const clientId = await registerAgentClient(env, "Sandbox developer");
    const { accessToken } = await connectAgent(env, browser, {
      clientId,
      scope: "broccoli:read broccoli:write offline_access",
    });

    expect(await sandboxTools(env, accessToken)).toEqual(["sandbox_module_guide"]);
    expect((await fetch(env.url + "/api/module-packages", { method: "POST" })).status).toBe(404);
  },
);

sandboxAgentTest(
  "the agent slot offers sandbox actions and explains how to upload",
  async ({ env, slotAgent }) => {
    expect(await sandboxTools(env, slotAgent.accessToken)).toEqual(
      ["sandbox_module_guide", ...actions].sort(),
    );
    const initialized = await callMcpMethod(env, slotAgent.accessToken, "initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "Test client", version: "1" },
    });
    expect(await initialized.json()).toMatchObject({
      result: {
        instructions: expect.stringContaining(
          "To try a module, upload it with sandbox_submit_candidate, then run it with sandbox_start.",
        ) as string,
      },
    });
  },
);

sandboxAgentTest(
  "every sandbox action requires a write-scoped token",
  async ({ env, slotAgent }) => {
    const clientId = await registerAgentClient(env, "Read-only client");
    const { accessToken } = await connectAgent(env, slotAgent.browser, { clientId });
    const sandboxId = randomUUID();
    for (const name of actions) {
      const input =
        name === "sandbox_start"
          ? { name: "Demo", packageIds: [] }
          : name === "sandbox_update"
            ? { sandboxId, packageIds: [] }
            : name === "sandbox_submit_candidate"
              ? {}
              : { sandboxId };
      const response = await callMcpTool(env, accessToken, name, input);
      expect(response.status, name).toBe(403);
      expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    }
  },
);

sandboxAgentTest(
  "a name alone starts a demo sandbox with an empty build",
  async ({ env, slotAgent }) => {
    const response = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", {
      name: "Demo",
    });
    const { result } = (await response.json()) as {
      result: { structuredContent: { sandboxId: string; runId: string; state: string } };
    };
    expect(result.structuredContent).toMatchObject({
      runId: expect.any(String) as string,
      state: "PREPARING",
    });
    const { sandboxId } = result.structuredContent;
    const status = await callMcpTool(env, slotAgent.accessToken, "sandbox_status", { sandboxId });
    expect(await status.json()).toMatchObject({
      result: {
        structuredContent: {
          sandboxes: [{ sandboxId, name: "Demo", build: { packages: [] } }],
        },
      },
    });
  },
);

sandboxAgentTest(
  "the agent can update, reset, stop and restart its stored demo sandbox",
  async ({ env, slotAgent }) => {
    const call = async (name: string, input: Record<string, unknown>) => {
      const response = await callMcpTool(env, slotAgent.accessToken, name, input);
      const { result } = (await response.json()) as {
        result: { structuredContent: Record<string, unknown> };
      };
      return result.structuredContent;
    };
    const started = await call("sandbox_start", { name: "Demo", packageIds: [] });
    const sandboxId = started.sandboxId;
    const updated = await call("sandbox_update", { sandboxId, packageIds: [] });
    const reset = await call("sandbox_reset", { sandboxId });
    expect(await call("sandbox_stop", { sandboxId })).toEqual({});
    const restarted = await call("sandbox_start", { sandboxId });
    for (const run of [started, updated, reset, restarted]) {
      expect(run).toEqual({ sandboxId, runId: expect.any(String) as string, state: "PREPARING" });
    }
    expect(new Set([started.runId, updated.runId, reset.runId, restarted.runId]).size).toBe(4);
    expect(await call("sandbox_status", { sandboxId })).toMatchObject({
      sandboxes: [{ sandboxId, run: { runId: restarted.runId, state: "PREPARING" } }],
    });
  },
);

sandboxAgentTest.for(["same", "new"] as const)(
  "returns the busy-slot message permitted for the %s connection",
  async (connection, { env, slotAgent }) => {
    const input = { name: "Demo", packageIds: [] };
    const started = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", input);
    const {
      result: {
        structuredContent: { runId },
      },
    } = (await started.json()) as {
      result: { structuredContent: { runId: string } };
    };
    let token = slotAgent.accessToken;
    if (connection === "new") {
      const clientId = await registerAgentClient(env, "Second developer client");
      const next = await connectAgent(env, slotAgent.browser, {
        clientId,
        scope: "broccoli:read broccoli:write offline_access",
      });
      token = next.accessToken;
    }

    const refused = await callMcpTool(env, token, "sandbox_start", input);

    const busy = "The agent slot is busy; stop its sandbox first.";
    const message =
      connection === "same"
        ? `${busy} To replace it, call sandbox_start again with replaceRunId ${runId}.`
        : busy;
    const { result } = (await refused.json()) as { result: unknown };
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: message }],
      _meta: { "broccoli/errorCode": "CONFLICT" },
    });
  },
);

async function sandboxTools(env: TestEnv, token: string) {
  const response = await callMcpMethod(env, token, "tools/list");
  const { result } = (await response.json()) as { result: { tools: { name: string }[] } };
  return result.tools
    .map((tool) => tool.name)
    .filter((name) => name.startsWith("sandbox_"))
    .sort();
}
