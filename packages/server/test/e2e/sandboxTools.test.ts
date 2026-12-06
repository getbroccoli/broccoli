import { randomUUID } from "node:crypto";
import { selfHostedSlots } from "@broccoli/api";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unixSocketControlTransport } from "@broccoli/api/testing";
import { onTestFinished } from "vitest";
import {
  callMcpMethod,
  callMcpTool,
  connectAgent,
  expect,
  readyAgentTest,
  registerAgentClient,
  sandboxAgentTest,
  tempSandboxFolder,
  TEST_OWNER,
  test,
  type TestEnv,
} from "#test/support";

const accessInputs: Record<string, Record<string, unknown>> = {
  sandbox_sign_in_as: { personName: "Daniel Okafor" },
  sandbox_call: { personName: "Sophie Turner", query: "{ me { isOwner } }" },
  sandbox_logs: { module: "timeOff", limit: 1 },
  sandbox_mail: { limit: 1 },
};

const actions = [
  ...Object.keys(accessInputs),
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
  const tools = await sandboxTools(env, accessToken);
  expect(tools.map(({ name }) => name)).toEqual(["sandbox_module_guide"]);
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

    expect((await sandboxTools(env, accessToken)).map(({ name }) => name)).toEqual([
      "sandbox_module_guide",
    ]);
    expect((await fetch(env.url + "/api/module-packages", { method: "POST" })).status).toBe(404);
  },
);

sandboxAgentTest(
  "the agent slot offers sandbox actions and explains how to upload",
  async ({ env, slotAgent }) => {
    const tools = await sandboxTools(env, slotAgent.accessToken);
    expect(tools.map(({ name }) => name).sort()).toEqual(
      ["sandbox_module_guide", ...actions].sort(),
    );
    for (const name of ["sandbox_logs", "sandbox_mail"])
      expect(tools.find((tool) => tool.name === name)?.annotations?.readOnlyHint, name).toBe(true);
    const schema = tools.find((tool) => tool.name === "sandbox_logs")?.outputSchema;
    expect(schema).toHaveProperty("properties.entries.items.properties.seq");
    expect(schema).not.toHaveProperty("properties.entries.items.properties.source");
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
    const lifecycleInputs: Record<string, Record<string, unknown>> = {
      sandbox_start: {
        name: "Demo",
        packageIds: [],
        startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
      },
      sandbox_update: { sandboxId, packageIds: [] },
      sandbox_submit_candidate: {},
    };
    for (const name of actions) {
      const input = accessInputs[name]
        ? { runId: sandboxId, ...accessInputs[name] }
        : (lifecycleInputs[name] ?? { sandboxId });
      const response = await callMcpTool(env, accessToken, name, input);
      expect(response.status, name).toBe(403);
      expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    }
  },
);

sandboxAgentTest(
  "a name alone starts a demo sandbox with an empty build",
  async ({ env, slotAgent, live }) => {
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
    expect(await live.service.read(live.owner, sandboxId)).toMatchObject({
      slot: "AGENT",
      startingData: "DEMO_DATA",
    });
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

sandboxAgentTest.for(["DEMO_DATA", "LIVE_SETTINGS_WITH_DEMO_PEOPLE"] as const)(
  "the agent can update, reset, stop and restart its stored %s sandbox",
  async (startingData, { env, slotAgent, live }) => {
    const call = async (name: string, input: Record<string, unknown>) => {
      const response = await callMcpTool(env, slotAgent.accessToken, name, input);
      const { result } = (await response.json()) as {
        result: { structuredContent: Record<string, unknown> };
      };
      return result.structuredContent;
    };
    const started = await call("sandbox_start", { name: "Demo", packageIds: [], startingData });
    const sandboxId = started.sandboxId as string;
    const before = await live.service.read(live.owner, sandboxId);
    expect(before).toMatchObject({ slot: "AGENT", startingData });
    const refused = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", {
      sandboxId,
      startingData,
    });
    expect(await refused.json()).toMatchObject({
      result: {
        isError: true,
        content: [{ text: expect.stringContaining("startingData: not_with_sandbox_id") as string }],
        _meta: { "broccoli/errorCode": "INVALID_INPUT" },
      },
    });
    expect(await live.service.read(live.owner, sandboxId)).toEqual(before);
    const updated = await call("sandbox_update", { sandboxId, packageIds: [] });
    const reset = await call("sandbox_reset", { sandboxId });
    expect(await call("sandbox_stop", { sandboxId })).toEqual({});
    const restarted = await call("sandbox_start", { sandboxId });
    for (const run of [started, updated, reset, restarted]) {
      expect(run).toEqual({ sandboxId, runId: expect.any(String) as string, state: "PREPARING" });
    }
    expect((await live.service.read(live.owner, sandboxId)).startingData).toBe(startingData);
    expect(new Set([started.runId, updated.runId, reset.runId, restarted.runId]).size).toBe(4);
    expect(await call("sandbox_status", { sandboxId })).toMatchObject({
      sandboxes: [{ sandboxId, run: { runId: restarted.runId, state: "PREPARING" } }],
    });
  },
);

sandboxAgentTest(
  "sandbox_start advertises and enforces the two supported choices",
  async ({ env, slotAgent, live }) => {
    const response = await callMcpMethod(env, slotAgent.accessToken, "tools/list");
    const { result } = (await response.json()) as {
      result: {
        tools: {
          name: string;
          inputSchema: { properties: { startingData?: unknown }; required?: string[] };
        }[];
      };
    };
    const schema = result.tools.find(({ name }) => name === "sandbox_start")!.inputSchema;
    expect(schema.properties.startingData).toMatchObject({
      type: "string",
      enum: ["DEMO_DATA", "LIVE_SETTINGS_WITH_DEMO_PEOPLE"],
    });
    expect(schema.required ?? []).not.toContain("startingData");
    for (const startingData of [null, "MASKED_SNAPSHOT", "FULL_SNAPSHOT", "unknown"]) {
      const refused = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", {
        name: "Refused",
        startingData,
      });
      const body = (await refused.json()) as {
        result?: { isError?: boolean; content?: { text: string }[] };
        error?: { code: number; message: string };
      };
      expect(body.error?.code === -32602 || body.result?.isError === true).toBe(true);
      expect(body.error?.message ?? body.result?.content?.[0]?.text).toContain("startingData");
    }
    expect(
      (await live.service.overview(live.owner, () => Promise.resolve("https://hr.example.com")))
        .items,
    ).toEqual([]);
  },
);

sandboxAgentTest.for(["same", "new"] as const)(
  "returns the busy-slot message permitted for the %s connection",
  async (connection, { env, slotAgent }) => {
    const input = { name: "Demo", packageIds: [] };
    const started = await callMcpTool(env, slotAgent.accessToken, "sandbox_start", input);
    const reply = (await started.json()) as { result: { structuredContent: { runId: string } } };
    const { runId } = reply.result.structuredContent;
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

readyAgentTest(
  "the four access tools hide a ready run from a second connection",
  async ({ env, slotAgent, runId }) => {
    const clientId = await registerAgentClient(env, "Second developer client");
    const { accessToken } = await connectAgent(env, slotAgent.browser, {
      clientId,
      scope: "broccoli:read broccoli:write offline_access",
    });
    for (const [name, input] of Object.entries(accessInputs)) {
      const response = await callMcpTool(env, accessToken, name, { runId, ...input });
      const { result } = (await response.json()) as {
        result: { isError?: boolean; _meta?: Record<string, string> };
      };
      expect(result.isError, name).toBe(true);
      expect(result._meta?.["broccoli/errorCode"], name).toBe("NOT_FOUND");
    }
  },
);

readyAgentTest(
  "the starting connection gets a sample sign-in link on the slot origin",
  async ({ env, slotAgent, runId }) => {
    const response = await callMcpTool(env, slotAgent.accessToken, "sandbox_sign_in_as", {
      runId,
      personName: "Daniel Okafor",
    });
    const { result } = (await response.json()) as {
      result: { structuredContent?: { url: string } };
    };
    expect(typeof result.structuredContent?.url).toBe("string");
    const link = new URL(result.structuredContent!.url);
    const slot = new URL(env.url);
    slot.port = "8082";
    expect(link.origin + link.pathname + link.search).toBe(slot.origin + "/sign-in");
    expect(link.hash.length).toBeGreaterThan(1);
  },
);

readyAgentTest(
  "refuses the demo owner as a sample person before minting a link",
  async ({ env, slotAgent, runId }) => {
    for (const [name, input] of [
      ["sandbox_sign_in_as", { personName: "Oliver Bennett" }],
      ["sandbox_call", { personName: "Oliver Bennett", query: "{ me { isOwner } }" }],
    ] as const) {
      const response = await callMcpTool(env, slotAgent.accessToken, name, { runId, ...input });

      const { result } = (await response.json()) as { result: unknown };
      expect(result, name).toEqual({
        isError: true,
        content: [{ type: "text", text: "The input is invalid. personName: owner_not_sample" }],
        _meta: { "broccoli/errorCode": "INVALID_INPUT" },
      });
    }
  },
);

readyAgentTest(
  "returns the ready run's GraphQL result, filtered logs and mail through MCP",
  async ({ env, slotAgent, runId }) => {
    const result = { data: { me: { isOwner: false } } };
    const at = "2026-01-15T10:00:00Z";
    const row = { seq: 4, at, stream: "stdout", level: "info", text: "sample", truncated: false };
    const logs = { entries: [row], evicted: 2, nextBefore: row.seq };
    const runnerLogs = { ...logs, entries: [{ ...row, source: "runner" }] };
    const filtered = { entries: [], evicted: 2, nextBefore: null };
    const mail = { mail: [], nextBefore: null };
    const folder = join(env.dataDir, "agent-slot");
    await writeFile(join(folder, "slot-credential"), "demo-slot", { mode: 0o600 });
    const socket = await unixSocketControlTransport(join(folder, "readout.sock")).serve(
      (req, res) => {
        const { pathname, searchParams } = new URL(req.url!, env.url);
        const path = `/v1/runs/${runId}`;
        if (req.method === "POST" && pathname === path + "/graphql")
          return res.end(JSON.stringify({ result }));
        if (req.method === "GET" && searchParams.get("limit") === "1") {
          if (pathname === path + "/logs") {
            const module = searchParams.get("module");
            if (module === null) return res.end(JSON.stringify(runnerLogs));
            if (module === "timeOff") return res.end(JSON.stringify(filtered));
          }
          if (pathname === path + "/mail") return res.end(JSON.stringify(mail));
        }
        res.writeHead(404).end();
      },
    );
    onTestFinished(() => socket.close());

    for (const [name, input, expected] of [
      ["sandbox_call", accessInputs.sandbox_call, { result }],
      ["sandbox_logs", accessInputs.sandbox_logs, filtered],
      ["sandbox_logs", { limit: 1 }, logs],
      ["sandbox_mail", accessInputs.sandbox_mail, mail],
    ] as const) {
      const response = await callMcpTool(env, slotAgent.accessToken, name, { runId, ...input });
      const reply = (await response.json()) as { result: { structuredContent?: unknown } };
      expect(reply.result.structuredContent, name).toEqual(expected);
    }
  },
);

async function sandboxTools(env: TestEnv, token: string) {
  type Tool = { name: string; outputSchema?: unknown; annotations?: { readOnlyHint?: boolean } };
  const response = await callMcpMethod(env, token, "tools/list");
  const { result } = (await response.json()) as { result: { tools: Tool[] } };
  return result.tools.filter(({ name }) => name.startsWith("sandbox_"));
}
