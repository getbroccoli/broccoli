import {
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  sseMessages,
  test,
  TEST_OWNER,
} from "#test/support";

const AGENT_CONNECTION_CHANGED =
  '{"type":"records.changed","records":[{"type":"agent_connection"},{"type":"ended_agent_connection"},{"type":"agent_token"}]}';
const AGENT_ACTIVITY_CHANGED = '{"type":"records.changed","records":[{"type":"agent_activity"}]}';

test("an agent's tool call sends the person's stream one activity nudge", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });
  const response = await browser.get("/api/live");
  const messages = sseMessages(response);
  try {
    expect(response.status).toBe(200);

    const called = await callMcpTool(env, accessToken, "who_am_i");

    expect(called.status).toBe(200);
    expect(await messages.next()).toBe(AGENT_ACTIVITY_CHANGED);
    expect(await messages.next(100)).toBeNull();
  } finally {
    await messages.cancel();
  }
});

test("connecting an agent and disconnecting each send the person's stream one nudge", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const response = await browser.get("/api/live");
  const messages = sseMessages(response);
  try {
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-encoding")).toBeNull();

    await connectAgent(env, browser, { clientId });

    expect(await messages.next()).toBe(AGENT_CONNECTION_CHANGED);

    const disconnected = await browser.graphql(
      "mutation { mcpAgents { disconnect { endedAgentConnection { reason } } } }",
    );

    expect(await disconnected.json()).toEqual({
      data: {
        mcpAgents: { disconnect: { endedAgentConnection: { reason: "DISCONNECTED_BY_PERSON" } } },
      },
    });
    expect(await messages.next()).toBe(AGENT_CONNECTION_CHANGED);
    expect(await messages.next(100)).toBeNull();
  } finally {
    await messages.cancel();
  }
});

test("refuses a live stream without a session", async ({ env }) => {
  await env.signInAsOwner();

  const response = await env.browser().get("/api/live");

  try {
    expect(response.status).toBe(401);
  } finally {
    await response.body?.cancel();
  }
});

test("a person's stream receives no nudge when another person's connection changes", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const credentials = { email: "another@example.com", password: TEST_OWNER.password };
  await env.seed.user(credentials);
  const { browser } = await env.signIn(credentials);
  const clientId = await registerAgentClient(env, "Claude Code");
  const response = await browser.get("/api/live");
  const messages = sseMessages(response);
  try {
    expect(response.status).toBe(200);

    await connectAgent(env, owner, { clientId });
    await connectAgent(env, browser, { clientId });

    expect(await messages.next()).toBe(AGENT_CONNECTION_CHANGED);
    expect(await messages.next(100)).toBeNull();
  } finally {
    await messages.cancel();
  }
});
