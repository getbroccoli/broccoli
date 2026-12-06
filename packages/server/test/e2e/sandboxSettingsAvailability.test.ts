import { randomUUID } from "node:crypto";
import {
  expect,
  preparedSandboxTest,
  sandboxAgentTest,
  sandboxGraphql,
  sandboxHost,
  sandboxSignIn,
  signSandboxTicket,
  signInAsManagedOwner,
  startManagedEnv,
  test,
  TEST_OWNER,
  type Browser,
} from "#test/support";

const overview = "{ sandboxes { release slots { slot readout } items { id } packages { id } } }";
const error = "error { __typename ... on Error { message } }";
const unavailable = { __typename: "UnavailableError", message: "Sandboxes run only on live." };

test("a self-hosted owner sees an empty overview without configured slots", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await expectEmptyOverview(browser);
  await expectUnavailableWrites(browser);
});

test("a managed owner sees an empty overview without a sandbox service", async () => {
  const { env, accounts } = await startManagedEnv();
  const browser = await signInAsManagedOwner(env, accounts);
  await expectEmptyOverview(browser);
  await expectUnavailableWrites(browser);
});

test("the empty overview requires an owner session", async ({ env }) => {
  await env.signInAsOwner();
  const credentials = { email: "admin@example.com", password: TEST_OWNER.password };
  await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  const admin = await env.signIn(credentials);
  for (const [browser, code] of [
    [env.browser(), "UNAUTHENTICATED"],
    [admin.browser, "FORBIDDEN"],
  ] as const) {
    expect(await (await browser.graphql(overview)).json()).toMatchObject({
      errors: [{ extensions: { code } }],
    });
  }
});

preparedSandboxTest(
  "the sandbox owner gets the live-only refusal for every Settings field",
  async ({ live, prepared }) => {
    const host = await sandboxHost(live, prepared);
    const ticket = signSandboxTicket(
      { ...prepared, userId: live.owner.user!.userId },
      host.sandboxKey,
      new Date(),
    );
    const signedIn = await sandboxSignIn(host.url, ticket);
    expect(signedIn.status).toBe(303);
    const cookie = signedIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const query = (document: string) => sandboxGraphql(host.url, document, cookie);
    for (const selection of [overview, `{storedSandbox(id:"${prepared.sandboxId}"){id}}`]) {
      expect(await query(selection)).toMatchObject({
        errors: [{ message: unavailable.message, extensions: { code: "UNAVAILABLE" } }],
      });
    }
    for (const mutation of mutations())
      expect(await query(mutation)).toEqual({
        data: { sandboxes: { result: { error: unavailable } } },
      });
  },
);

sandboxAgentTest(
  "Settings queries and mutations require an owner session on live",
  async ({ env, slotAgent }) => {
    const id = randomUUID();
    const credentials = { email: "admin@example.com", password: TEST_OWNER.password };
    await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
    const admin = await env.signIn(credentials);
    expect(await (await slotAgent.browser.graphql(overview)).json()).toMatchObject({
      data: { sandboxes: { items: [] } },
    });
    for (const [browser, code] of [
      [env.browser(), "UNAUTHENTICATED"],
      [admin.browser, "FORBIDDEN"],
    ] as const) {
      for (const document of [overview, `{storedSandbox(id:"${id}"){id}}`, ...mutations()]) {
        expect(await (await browser.graphql(document)).json()).toMatchObject({
          errors: [{ extensions: { code } }],
        });
      }
    }
  },
);

sandboxAgentTest(
  "stopping a missing sandbox returns a not-found payload",
  async ({ slotAgent: { browser } }) => {
    expect(
      await (
        await browser.graphql(
          `mutation($id: ID!) { sandboxes { stopSandbox(id: $id) { sandbox { id } ${error} } } }`,
          { id: randomUUID() },
        )
      ).json(),
    ).toEqual({
      data: {
        sandboxes: {
          stopSandbox: {
            sandbox: null,
            error: {
              __typename: "NotFoundError",
              message: "This sandbox doesn't exist.",
            },
          },
        },
      },
    });
  },
);

sandboxAgentTest(
  "creating a sandbox from unavailable data returns its reason",
  async ({ slotAgent: { browser } }) => {
    const response = await browser.graphql(
      `mutation($input: CreateSandboxInput!) { sandboxes { createSandbox(input: $input) { sandbox { id } ${error} } } }`,
      {
        input: { name: "Demo", startingData: "FULL_SNAPSHOT" },
      },
    );
    expect(await response.json()).toMatchObject({
      data: {
        sandboxes: {
          createSandbox: {
            sandbox: null,
            error: {
              __typename: "UnavailableError",
              message: "Only demo data is available as starting data.",
            },
          },
        },
      },
    });
  },
);

async function expectEmptyOverview(browser: Browser) {
  expect(await (await browser.graphql(overview)).json()).toEqual({
    data: {
      sandboxes: {
        release: "1.0",
        slots: [
          { slot: "AGENT", readout: "SLOT_NOT_SET_UP" },
          { slot: "PEOPLE", readout: "SLOT_NOT_SET_UP" },
        ],
        items: [],
        packages: [],
      },
    },
  });
}
async function expectUnavailableWrites(browser: Browser) {
  for (const mutation of mutations())
    expect(await (await browser.graphql(mutation)).json()).toEqual({
      data: { sandboxes: { result: { error: unavailable } } },
    });
}
function mutations() {
  const id = JSON.stringify(randomUUID());
  return [
    `createSandbox(input:{name:"Demo",startingData:DEMO_DATA})`,
    `restartSandbox(input:{id:${id}})`,
    `resetSandbox(id:${id})`,
    `stopSandbox(id:${id})`,
    `openSandbox(id:${id})`,
    `deleteSandbox(id:${id})`,
  ].map((field) => `mutation {sandboxes { result: ${field} { ${error} } }}`);
}
