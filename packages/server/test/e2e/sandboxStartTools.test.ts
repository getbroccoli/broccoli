import { callMcpMethod, callMcpTool, expect, sandboxAgentTest } from "#test/support";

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
