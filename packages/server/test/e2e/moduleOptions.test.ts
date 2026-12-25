import {
  type Browser,
  callMcpTool,
  connectAgent,
  exampleTest,
  expect,
  registerAgentClient,
  signInEmployee,
} from "#test/support";

exampleTest(
  "the owner changes the Example module's settings and sees them in history",
  async ({ env }) => {
    const { browser } = await env.signInAsOwner();

    const response = await update(browser, { keyPrefix: "BRO", startNumber: 400 });

    expect(await response.json()).toEqual({
      data: {
        moduleOptions: {
          update: {
            moduleOptions: {
              id: "acme.example",
              label: "Example",
              options: [
                { key: "keyPrefix", value: "BRO", defaultValue: "ISS", pattern: "[A-Z]{2,5}" },
                { key: "startNumber", intValue: 400, intDefault: 1, min: 1 },
              ],
            },
            error: null,
          },
        },
      },
    });
    const history = await browser.graphql(`{
    recordHistory(recordType: "MODULE_OPTIONS", recordId: "acme.example") {
      edges { node { changes { field oldValue newValue } } }
    }
  }`);
    expect(await history.json()).toEqual({
      data: {
        recordHistory: {
          edges: [
            {
              node: {
                changes: [
                  { field: "keyPrefix", oldValue: "ISS", newValue: "BRO" },
                  { field: "startNumber", oldValue: "1", newValue: "400" },
                ],
              },
            },
          ],
        },
      },
    });
  },
);

exampleTest("a lower start number shows the Example module's reason", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await update(browser, { startNumber: 400 });

  const response = await update(browser, { startNumber: 399 });

  expect(await response.json()).toMatchObject({
    data: {
      moduleOptions: {
        update: {
          moduleOptions: null,
          error: {
            __typename: "ConflictError",
            message: "The start number can't go lower than 400.",
          },
        },
      },
    },
  });
});

exampleTest("an employee sees no module settings and cannot change them", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");

  const listed = await sam.browser.graphql("{ moduleOptions { id } }");
  const changed = await update(sam.browser, { keyPrefix: "BRO" });

  expect(await listed.json()).toEqual({ data: { moduleOptions: [] } });
  expect(await changed.json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

exampleTest(
  "an agent lists module settings, and changes them only with write access",
  async ({ env }) => {
    const { browser } = await env.signInAsOwner();
    const clientId = await registerAgentClient(env, "Claude Code");
    const reader = await connectAgent(env, browser, { clientId });
    const writer = await connectAgent(env, browser, {
      clientId,
      scope: "broccoli:read broccoli:write offline_access",
    });

    const listed = await callMcpTool(env, reader.accessToken, "list_module_options");
    const readOnly = await callMcpTool(env, reader.accessToken, "update_module_options", {
      moduleId: "acme.example",
      values: { keyPrefix: "BRO" },
    });
    const changed = await callMcpTool(env, writer.accessToken, "update_module_options", {
      moduleId: "acme.example",
      values: { keyPrefix: "BRO" },
    });

    expect(await listed.json()).toMatchObject({
      result: {
        structuredContent: {
          modules: [
            {
              moduleId: "acme.example",
              label: "Example",
              options: [
                { key: "keyPrefix", kind: "text", value: "ISS" },
                { key: "startNumber", kind: "integer", value: 1 },
              ],
            },
          ],
        },
      },
    });
    expect(readOnly.status).toBe(403);
    expect(await changed.json()).toMatchObject({
      result: { structuredContent: { options: [{ key: "keyPrefix", value: "BRO" }, {}] } },
    });
  },
);

exampleTest(
  "an agent's refused change carries the module's reason, and activity only the outcome",
  async ({ env }) => {
    const { browser } = await env.signInAsOwner();
    const clientId = await registerAgentClient(env, "Claude Code");
    const { accessToken } = await connectAgent(env, browser, {
      clientId,
      scope: "broccoli:read broccoli:write offline_access",
    });
    await update(browser, { startNumber: 400 });

    const refused = await callMcpTool(env, accessToken, "update_module_options", {
      moduleId: "acme.example",
      values: { startNumber: 3 },
    });

    expect(await refused.json()).toMatchObject({
      result: {
        isError: true,
        content: [{ type: "text", text: "The start number can't go lower than 400." }],
      },
    });
    const activity = await browser.graphql(
      "{ myAgentActivity { edges { node { tool outcome resultCount } } } }",
    );
    expect(await activity.json()).toEqual({
      data: {
        myAgentActivity: {
          edges: [
            {
              node: {
                tool: "update_module_options",
                outcome: "MISTAKE_IN_AGENT_CALL",
                resultCount: null,
              },
            },
          ],
        },
      },
    });
  },
);

function update(browser: Browser, values: Record<string, unknown>) {
  return browser.graphql(
    `mutation($input: ModuleOptionsUpdateInput!) {
      moduleOptions {
        update(input: $input) {
          moduleOptions {
            id
            label
            options {
              key
              ... on TextModuleOption { value defaultValue pattern }
              ... on IntegerModuleOption { intValue: value intDefault: defaultValue min }
            }
          }
          error { __typename ... on Error { message } }
        }
      }
    }`,
    { input: { moduleId: "acme.example", valuesJson: values } },
  );
}
