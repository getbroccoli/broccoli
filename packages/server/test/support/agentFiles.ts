import {
  type Browser,
  callMcpTool,
  connectAgent,
  expect,
  type McpToolResult,
  registerAgentClient,
  type TestEnv,
  toolResultOf,
} from "@getbroccoli/api/testing";

const READ_AND_WRITE = "broccoli:read broccoli:write offline_access";

export type ToolAgent = (tool: string, input: Record<string, unknown>) => Promise<McpToolResult>;

/** An agent connected to the real server as the browser's person. */
export async function connectedToolAgent(env: TestEnv, browser: Browser): Promise<ToolAgent> {
  const accessToken = await connectReadAndWriteAgent(env, browser);
  return async (tool, input) => toolResultOf(await callMcpTool(env, accessToken, tool, input));
}

/** The access token of a new agent that may read and write as the browser's person. */
export async function connectReadAndWriteAgent(
  env: Pick<TestEnv, "url">,
  browser: Browser,
): Promise<string> {
  const clientId = await registerAgentClient(env, "Test agent");
  const { accessToken } = await connectAgent(env, browser, { clientId, scope: READ_AND_WRITE });
  return accessToken;
}

/** The ticket in an answer's one-time file link. */
export async function fileLinkTicket(
  agent: ToolAgent,
  tool: "run_read" | "run_write",
  input: object,
) {
  const result = await agent(tool, input as Record<string, unknown>);
  const { link } = (result.structuredContent ?? {}) as { link?: { command: string } };
  const ticket = /Bearer %s\\n' '([^']+)'/.exec(link?.command ?? "")?.[1];
  if (!ticket) {
    throw new Error(`The answer has no link: ${JSON.stringify(result)}`);
  }
  return ticket;
}

/** Sends a file through a new upload link. */
export async function uploadByLink(
  env: TestEnv,
  agent: ToolAgent,
  tool: "run_read" | "run_write",
  input: object,
  bytes: Buffer,
) {
  const ticket = await fileLinkTicket(agent, tool, input);
  return useFileLink(env, ticket, bytes);
}

/** Gets a file through a new download link. */
export async function downloadByLink(
  env: TestEnv,
  agent: ToolAgent,
  operation: string,
  values: object,
) {
  const ticket = await fileLinkTicket(agent, "run_read", { operation, values });
  return useFileLink(env, ticket);
}

/** Uses a one-time file link as the agent's command does. */
export function useFileLink(env: TestEnv, ticket: string, body?: Buffer) {
  return fetch(`${env.url}/api/agent-files`, {
    method: "POST",
    headers: { authorization: `Bearer ${ticket}` },
    body,
  });
}

/** Sets up the owner's document categories with Handbook. */
export async function setUpHandbookDocument(browser: Browser): Promise<void> {
  const response = await browser.graphql(
    `mutation {
      documents {
        setUpWithCategories(input: { suggestionKeys: ["handbook"], ownCategories: [] }) {
          documentSetup { isSetUp }
          error { __typename }
        }
      }
    }`,
  );
  expect(await response.json()).toMatchObject({
    data: { documents: { setUpWithCategories: { documentSetup: { isSetUp: true }, error: null } } },
  });
}
