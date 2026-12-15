import {
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  setUpRequests,
  test,
} from "#test/support";

test("a read-only agent can check leave, preview it and list tasks", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Read client");
  const { accessToken } = await connectAgent(env, browser, { clientId });
  const reason = "You have no employee record in Broccoli.";

  const balance = await callMcpTool(env, accessToken, "my_leave_balance");
  const preview = await callMcpTool(env, accessToken, "preview_leave", {
    timeOffTypeId: "00000000-0000-4000-8000-000000000001",
    startDate: "2026-12-07",
    endDate: "2026-12-07",
  });
  const tasks = await callMcpTool(env, accessToken, "list_my_tasks");

  expect(await balance.json()).toMatchObject({
    result: { structuredContent: { types: [], reason } },
  });
  expect(preview.status).toBe(200);
  expect(await tasks.json()).toMatchObject({
    result: {
      structuredContent: {
        needsYou: [],
        waitingOnOthers: [],
        resolvedRecently: [],
        reason,
      },
    },
  });
});

test("read tools refuse a token without broccoli:read", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Write-only client");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:write offline_access",
  });

  for (const tool of ["who_am_i", "my_leave_balance", "preview_leave", "list_my_tasks"]) {
    const response = await callMcpTool(env, accessToken, tool);
    expect(response.status, tool).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  }
});

test("request_leave tells a read-only agent which scopes to request", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Read client");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpTool(env, accessToken, "request_leave", { statuz: "done" });

  expect(response.status).toBe(403);
  const challenge = response.headers.get("www-authenticate");
  expect(challenge).toContain('error="insufficient_scope"');
  expect(challenge).toContain('scope="broccoli:read broccoli:write"');
});

test("request_leave rejects an unsupported field beside valid ones and requests nothing", async ({
  env,
}) => {
  const { amira, input } = await setUpRequests(env);
  const clientId = await registerAgentClient(env, "Leave writer");
  const { accessToken } = await connectAgent(env, amira.browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  const valid = {
    timeOffTypeId: input.timeOffTypeId,
    startDate: input.startDate,
    endDate: input.endDate,
    halfDays: input.halfDays,
    expectedDays: 2.5,
  };

  const response = await callMcpTool(env, accessToken, "request_leave", {
    ...valid,
    expectedDay: 2.5,
  });

  expect(response.status).toBe(200);
  const raw = await response.text();
  expect(raw).not.toContain("2.5");
  for (const value of [valid.startDate, valid.endDate, valid.timeOffTypeId, amira.id]) {
    expect(raw).not.toContain(value);
  }
  const { result } = JSON.parse(raw) as { result: ToolResult };
  expect(result).toMatchObject({
    isError: true,
    content: [
      {
        type: "text",
        text: unsupportedText("request_leave", "expectedDay"),
      },
    ],
  });
  expect(result.structuredContent).toBeUndefined();
  const requests = await amira.browser.graphql(
    "query Requests($id: ID!) { employee(id: $id) { timeOffRequests { id } } }",
    { id: amira.id },
  );
  expect(await requests.json()).toEqual({ data: { employee: { timeOffRequests: [] } } });
});

test("my_leave_balance accepts no arguments and rejects an unsupported field", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Read client");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const refused = await callMcpTool(env, accessToken, "my_leave_balance", { statuz: "done" });
  const valid = await callMcpTool(env, accessToken, "my_leave_balance");

  expect(refused.status).toBe(200);
  expect(await refused.json()).toMatchObject({
    result: {
      isError: true,
      content: [{ type: "text", text: unsupportedText("my_leave_balance", "statuz") }],
    },
  });
  expect(valid.status).toBe(200);
  expect(await valid.json()).toMatchObject({
    result: {
      structuredContent: { types: [], reason: "You have no employee record in Broccoli." },
    },
  });
});

test("preview_leave accepts a valid request without halfDays", async ({ env }) => {
  const { amira, input } = await setUpRequests(env);
  const clientId = await registerAgentClient(env, "Read client");
  const { accessToken } = await connectAgent(env, amira.browser, { clientId });

  const response = await callMcpTool(env, accessToken, "preview_leave", {
    timeOffTypeId: input.timeOffTypeId,
    startDate: input.startDate,
    endDate: input.endDate,
  });

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    result: { structuredContent: { totalDays: 3, refusal: null } },
  });
});

interface ToolResult {
  isError?: boolean;
  content?: { type: string; text: string }[];
  structuredContent?: unknown;
}

function unsupportedText(tool: string, field: string) {
  return `MCP error -32602: Input validation error: Invalid arguments for tool ${tool}: Unsupported argument for ${tool}: "${field}". Call tools/list to see the input schema.`;
}
