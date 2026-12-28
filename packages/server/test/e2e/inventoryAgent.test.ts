import {
  type Browser,
  callMcpTool,
  connectAgent,
  expect,
  registerAgentClient,
  signInEmployee,
  test,
  TEST_OWNER,
  type TestEnv,
} from "#test/support";

/** Electronic device, the seeded category a laptop belongs to. */
const ELECTRONIC_DEVICE = "c644eef3-1679-48eb-83f7-9baf79e9a004";

const CREATE_AGENT_TOKEN = `mutation Create($input: CreateAgentTokenInput!) {
  mcpAgents {
    createAgentToken(input: $input) {
      agentToken { id }
      secret
      error { __typename }
    }
  }
}`;

test("Sam's connected agent lists the laptop he holds", async ({ env }) => {
  const sam = await giveSamALaptop(env);
  const clientId = await registerAgentClient(env, "Sam's agent");
  const agent = await connectAgent(env, sam.browser, {
    clientId,
    scope: "broccoli:read offline_access",
  });

  const response = await callMcpTool(env, agent.accessToken, "inventory_list_my_assets");

  expect(response.status).toBe(200);
  expect(agent.scope).toContain("broccoli:read");
  const body = (await response.json()) as { result: { structuredContent: { assets: object[] } } };
  expect(body.result.structuredContent).toMatchObject({
    hasMore: false,
    reason: null,
    assets: [
      {
        title: "MacBook Pro 14 · 00001",
        tag: "00001",
        status: "ASSIGNED",
        holder: { id: sam.id, name: "Sam Carter" },
        model: { name: "MacBook Pro 14" },
      },
    ],
  });
  expect(body.result.structuredContent.assets).toHaveLength(1);
  expect(JSON.stringify(body)).not.toContain("purchasePrice");
});

test("setting and clearing Sam's end date adds and removes his assets in Holder leaving", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const manager = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const sam = await signInEmployee(env, "Sam", [], "Carter");
  const laptop = await handOutDevice(manager.browser, sam.id, "Laptop");
  const phone = await handOutDevice(manager.browser, sam.id, "Phone");
  const setEndDate = async (endDate: string | null) => {
    const response = await owner.graphql(
      `mutation($input: EmployeeUpdateInput!) {
        employees { update(input: $input) { employee { endDate } error { __typename } } }
      }`,
      { input: { id: sam.id, endDate } },
    );
    expect(await response.json()).toMatchObject({
      data: { employees: { update: { employee: { endDate }, error: null } } },
    });
  };

  await setEndDate("2027-06-30");

  const assets = await holderLeaving(manager.browser);
  expect(assets).toHaveLength(2);
  expect(assets).toEqual(
    expect.arrayContaining(
      [laptop, phone].map((id) => ({
        node: { id, valuesJson: { leavingOn: "2027-06-30" } },
      })),
    ),
  );

  await setEndDate(null);

  expect(await holderLeaving(manager.browser)).toEqual([]);
});

test("a token whose areas omit Inventory is refused the asset list", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser, ["timeOff"]);

  const response = await callMcpTool(env, secret, "inventory_list_my_assets");

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach inventory.",
  });
});

test("the areas name Inventory for people", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql(`{ agentTokenOptions { areas { id name } } }`);

  const { data } = (await response.json()) as {
    data: { agentTokenOptions: { areas: { id: string; name: string }[] } };
  };
  expect(data.agentTokenOptions.areas).toContainEqual({ id: "inventory", name: "Inventory" });
});

/** An inventory manager hands Sam Carter one laptop. */
async function giveSamALaptop(env: TestEnv) {
  await env.seed.owner();
  const manager = await signInEmployee(env, "Ida", ["inventory.MANAGER"]);
  const sam = await signInEmployee(env, "Sam", [], "Carter");
  await handOutDevice(manager.browser, sam.id, "MacBook Pro 14");
  return sam;
}

async function holderLeaving(browser: Browser) {
  const response = await browser.graphql(`{
    records(recordType: "inventory.Asset", fields: ["leavingOn"], filter: [{field: "leavingOn", isEmpty: false}]) {
      edges { node { id valuesJson } }
    }
  }`);
  const body = (await response.json()) as { data: { records: { edges: object[] } } };
  return body.data.records.edges;
}

async function handOutDevice(browser: Browser, holder: string, name: string) {
  const modelId = idOf(
    await callPage(browser, "inventory.addModel", {
      name,
      manufacturer: "Apple",
      category: ELECTRONIC_DEVICE,
    }),
  );
  const assetId = idOf(await callPage(browser, "inventory.addAsset", { model: modelId }));
  await callPage(browser, "inventory.handOut", { assetId, holder, conditionOut: "GOOD" });
  return assetId;
}

async function callPage(browser: Browser, action: string, valuesJson: object) {
  const response = await browser.graphql(
    `mutation Call($input: AppPageCallInput!) {
      appPages { call(input: $input) {
        resultJson
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { action, valuesJson } },
  );
  const body = (await response.json()) as {
    data: { appPages: { call: { resultJson: { id: string } | null; error: unknown } } };
  };
  expect(body.data.appPages.call.error).toBeNull();
  return body.data.appPages.call.resultJson;
}

function idOf(result: { id: string } | null): string {
  if (!result?.id) throw new Error("The page action returned no id.");
  return result.id;
}

async function signInSam(env: TestEnv) {
  await env.signInAsOwner();
  const credentials = { email: "sam@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  await env.seed.employee({ firstName: "Sam", userId: user.id });
  const { browser } = await env.signIn(credentials);
  return { browser };
}

async function createToken(browser: Browser, modules: string[]) {
  const response = await browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", modules, access: "READ_AND_WRITE" },
  });
  const { data } = (await response.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string; error: null } } };
  };
  expect(data.mcpAgents.createAgentToken.error).toBeNull();
  return data.mcpAgents.createAgentToken;
}
