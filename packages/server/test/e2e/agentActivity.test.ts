import { afterEach, beforeEach, vi } from "vitest";

import {
  type Browser,
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  setUpRequests,
  test,
  toolResultOf,
} from "#test/support";

test("who_am_i records an answered call with no result count", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpTool(env, accessToken, "who_am_i");

  expect(response.status).toBe(200);
  const connection = await browser.graphql("{ myAgentConnection { lastAnsweredAt } }");
  expect(await connection.json()).toEqual({
    data: { myAgentConnection: { lastAnsweredAt: expect.any(String) as unknown } },
  });
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Claude Code",
              tool: "who_am_i",
              outcome: "ANSWERED_BY_BROCCOLI",
              resultCount: null,
              readOnly: true,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("find_people activity shows the returned count without the search or people's details", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  await env.seed.employee({ firstName: "Avery", lastName: "Stone" });
  await env.seed.employee({ firstName: "Robin", lastName: "Reed" });
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpTool(env, accessToken, "find_people", { search: "Avery" });

  expect(response.status).toBe(200);
  const answer = (await response.json()) as {
    result: { structuredContent: { people: unknown[] } };
  };
  expect(answer.result.structuredContent.people).toHaveLength(1);
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Claude Code",
              tool: "find_people",
              outcome: "ANSWERED_BY_BROCCOLI",
              resultCount: answer.result.structuredContent.people.length,
              readOnly: true,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("a call without broccoli:read records a refusal", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Write-only client");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:write offline_access",
  });

  const response = await callMcpTool(env, accessToken, "who_am_i");

  expect(response.status).toBe(403);
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Write-only client",
              tool: "who_am_i",
              outcome: "REFUSED_BY_BROCCOLI",
              resultCount: null,
              readOnly: false,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("find_people with an invalid cursor records a mistake in the call", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpTool(env, accessToken, "find_people", { after: "invalid-cursor" });

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ result: { isError: true } });
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Claude Code",
              tool: "find_people",
              outcome: "MISTAKE_IN_AGENT_CALL",
              resultCount: null,
              readOnly: false,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("find_people with a search longer than 100 characters records a mistake in the call", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpTool(env, accessToken, "find_people", { search: "a".repeat(101) });

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ result: { isError: true } });
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Claude Code",
              tool: "find_people",
              outcome: "MISTAKE_IN_AGENT_CALL",
              resultCount: null,
              readOnly: false,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("a disconnected agent's calls stay listed with its name", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });
  expect((await callMcpTool(env, accessToken, "who_am_i")).status).toBe(200);

  const disconnected = await browser.graphql(
    "mutation { mcpAgents { disconnect { endedAgentConnection { id reason } } } }",
  );

  expect(await disconnected.json()).toMatchObject({
    data: {
      mcpAgents: { disconnect: { endedAgentConnection: { reason: "DISCONNECTED_BY_PERSON" } } },
    },
  });
  expect(await readActivity(browser)).toEqual({
    data: {
      myAgentActivity: {
        edges: [
          {
            node: {
              id: expect.any(String) as unknown,
              clientName: "Claude Code",
              tool: "who_am_i",
              outcome: "ANSWERED_BY_BROCCOLI",
              resultCount: null,
              readOnly: true,
              calledAt: expect.any(String) as unknown,
            },
          },
        ],
      },
    },
  });
});

test("tools/list and a call after disconnect record no activity", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const tools = await fetch(`${env.url}/api/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

  expect(tools.status).toBe(200);
  expect(await tools.json()).toMatchObject({ result: { tools: expect.any(Array) as unknown } });
  const connection = await browser.graphql("{ myAgentConnection { lastAnsweredAt } }");
  expect(await connection.json()).toEqual({
    data: { myAgentConnection: { lastAnsweredAt: null } },
  });
  expect(await readActivity(browser)).toEqual({ data: { myAgentActivity: { edges: [] } } });
  const disconnected = await browser.graphql(
    "mutation { mcpAgents { disconnect { endedAgentConnection { id reason } } } }",
  );
  expect(await disconnected.json()).toMatchObject({
    data: {
      mcpAgents: { disconnect: { endedAgentConnection: { reason: "DISCONNECTED_BY_PERSON" } } },
    },
  });
  expect((await callMcpTool(env, accessToken, "who_am_i")).status).toBe(401);
  expect(await readActivity(browser)).toEqual({ data: { myAgentActivity: { edges: [] } } });
});

const activityPageQuery = `
  query AgentActivityPage($first: Int, $after: String) {
    myAgentActivity(first: $first, after: $after) {
      edges { node { id tool readOnly } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

interface AgentActivityPage {
  edges: { node: { id: string; tool: string; readOnly: boolean } }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

test("an older activity page fetched with after exposes readOnly", async ({ env }) => {
  const { amira, input } = await setUpRequests(env);
  const clientId = await registerAgentClient(env, "Claude Code");
  const { accessToken } = await connectAgent(env, amira.browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  expect((await callMcpTool(env, accessToken, "my_leave_balance")).status).toBe(200);
  const change = await callMcpTool(env, accessToken, "request_leave", {
    timeOffTypeId: input.timeOffTypeId,
    startDate: input.startDate,
    endDate: input.endDate,
    halfDays: input.halfDays,
    expectedDays: 2.5,
  });
  expect(change.status).toBe(200);
  expect(await toolResultOf(change)).not.toHaveProperty("isError");

  const first = await agentActivityPage(amira.browser, { first: 1 });

  expect(first.edges).toEqual([
    {
      node: {
        id: expect.any(String) as unknown,
        tool: "request_leave",
        readOnly: false,
      },
    },
  ]);
  expect(first.pageInfo.hasNextPage).toBe(true);

  const next = await agentActivityPage(amira.browser, {
    first: 1,
    after: first.pageInfo.endCursor,
  });

  expect(next.edges).toEqual([
    {
      node: {
        id: expect.any(String) as unknown,
        tool: "my_leave_balance",
        readOnly: true,
      },
    },
  ]);
  expect(next.pageInfo.hasNextPage).toBe(false);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));
});

afterEach(() => vi.useRealTimers());

async function agentActivityPage(
  browser: Browser,
  variables: { first: number; after?: string | null },
): Promise<AgentActivityPage> {
  const response = await browser.graphql(activityPageQuery, variables);
  const body = (await response.json()) as { data: { myAgentActivity: AgentActivityPage } };
  return body.data.myAgentActivity;
}

async function readActivity(browser: Browser): Promise<unknown> {
  const response = await browser.graphql(`
    query {
      myAgentActivity {
        edges { node { id clientName tool outcome resultCount readOnly calledAt } }
      }
    }
  `);
  return response.json();
}
