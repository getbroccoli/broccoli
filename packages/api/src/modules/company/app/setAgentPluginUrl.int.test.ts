import {
  ADMIN,
  companyService,
  EMPLOYEE,
  expect,
  SETUP_HOLDER,
  signedIn,
  test,
} from "#test/support";

const url = "https://chatgpt.com/plugins/plugin_example";

test("employees see the plugin shared by an admin", async ({ orm }) => {
  const company = companyService(orm);
  await company.setAgentPluginUrl(ADMIN, "CHATGPT", url);

  expect((await company.getCompany(EMPLOYEE)).chatgptPluginUrl).toBe(url);
});

test("an admin's agent shares the plugin for them", async ({ orm }) => {
  const company = companyService(orm);
  const agent = signedIn(orm, {
    profiles: ["ADMIN"],
    employeeId: null,
    agentConnection: { id: "agent-connection", scopes: ["broccoli:read", "broccoli:write"] },
  });

  await company.setAgentPluginUrl(agent, "CHATGPT", url);

  expect((await company.getCompany(EMPLOYEE)).chatgptPluginUrl).toBe(url);
});

test("clearing a shared link leaves the other client in place", async ({ orm }) => {
  const company = companyService(orm);
  await company.setAgentPluginUrl(ADMIN, "CHATGPT", url);
  await company.setAgentPluginUrl(
    ADMIN,
    "CLAUDE",
    "https://claude.ai/customize/plugins/id/example",
  );

  await company.setAgentPluginUrl(ADMIN, "CLAUDE", null);

  expect(await company.getCompany(EMPLOYEE)).toMatchObject({
    chatgptPluginUrl: url,
    claudePluginUrl: null,
  });
});

test.for([EMPLOYEE, SETUP_HOLDER])(
  "refuses a caller without workspace management",
  async (ctx, { orm }) => {
    await expect(companyService(orm).setAgentPluginUrl(ctx, "CHATGPT", url)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);

test("an invalid link leaves the existing link in place", async ({ orm }) => {
  const company = companyService(orm);
  await company.setAgentPluginUrl(ADMIN, "CHATGPT", url);

  await expect(
    company.setAgentPluginUrl(ADMIN, "CHATGPT", "https://example.org"),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect((await company.getCompany(EMPLOYEE)).chatgptPluginUrl).toBe(url);
});
