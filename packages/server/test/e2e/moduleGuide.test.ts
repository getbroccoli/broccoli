import {
  callMcpMethod,
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  test,
} from "#test/support";

test("a read-only agent receives the same module guide as the public Markdown route", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Read client");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:read offline_access",
  });

  const page = await fetch(`${env.url}/api/module-guide`);
  const tool = await callMcpTool(env, accessToken, "sandbox_module_guide");

  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toContain("text/markdown");
  expect(page.headers.get("cache-control")).toBe("no-store");
  const guide = await page.text();
  expect(guide.trim().length).toBeGreaterThan(0);
  expect(tool.status).toBe(200);
  expect(await tool.json()).toMatchObject({ result: { structuredContent: { guide } } });
});

test("the module guide tool refuses a token without broccoli:read", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Write-only client");
  const { accessToken } = await connectAgent(env, browser, {
    clientId,
    scope: "broccoli:write offline_access",
  });

  const response = await callMcpTool(env, accessToken, "sandbox_module_guide");

  expect(response.status).toBe(403);
});

test("the MCP initialization instructions name the module guide tool", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Test client");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const response = await callMcpMethod(env, accessToken, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "Test client", version: "1" },
  });

  expect(await response.json()).toMatchObject({
    result: { instructions: expect.stringContaining("sandbox_module_guide") as unknown },
  });
});
