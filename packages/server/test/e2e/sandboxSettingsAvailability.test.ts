import { randomUUID } from "node:crypto";
import {
  readyManagedPackageRun,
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
const publishHistory = "{ sandboxes { publishAttempts(first: 1) { edges { node { id } } } } }";
const releaseStatus = "{ sandboxes { lastPublishAttempt { id } } }";
const activeRelease = "{ sandboxes { activeRelease { id } } }";
const unavailable = { __typename: "UnavailableError", message: "Sandboxes run only on live." };

test("a self-hosted owner sees an empty overview without configured slots", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await expectEmptyOverview(browser);
  await expectUnavailableWrites(browser);
});

test("only the signed-in owner reaches the publish history without configured slots", async ({
  env,
}) => {
  const { browser } = await env.signInAsOwner();
  expect(await (await browser.graphql(publishHistory)).json()).toEqual({
    data: { sandboxes: { publishAttempts: { edges: [] } } },
  });
  expect(await (await browser.graphql(publishMissingVersion())).json()).toEqual({
    data: {
      sandboxes: {
        publishVersion: {
          attempt: null,
          error: {
            __typename: "UnavailableError",
            message: "This installation cannot release builds.",
          },
        },
      },
    },
  });
});

test("a managed owner cannot publish a version", async () => {
  const releaseIdentity = "sha256:" + "1".repeat(64);
  const { env, accounts } = await startManagedEnv({ releaseIdentity });
  const browser = await signInAsManagedOwner(env, accounts);
  await expectEmptyOverview(browser);
  await expectUnavailableWrites(browser);

  const input = await readyManagedPackageRun(env, releaseIdentity);
  const settings = () =>
    browser.graphql(
      `{ sandboxes {
        liveBuild { release releaseIdentity packages { digest } }
        releaseRefusal lastPublishAttempt { id } activeRelease { id }
        publishAttempts(first: 1) { edges { node { id } } }
      } }`,
    );
  const before = await (await settings()).json();
  expect(before).toEqual({
    data: {
      sandboxes: {
        liveBuild: { release: "1.0", releaseIdentity, packages: [] },
        releaseRefusal: "This installation cannot release builds.",
        lastPublishAttempt: null,
        activeRelease: null,
        publishAttempts: { edges: [] },
      },
    },
  });

  const published = await browser.graphql(
    `mutation($input: SandboxVersionPublishInput!) { sandboxes { publishVersion(input: $input) {
      attempt { id } error { __typename ... on Error { message } }
    } } }`,
    { input },
  );
  expect(await published.json()).toEqual({
    data: {
      sandboxes: {
        publishVersion: {
          attempt: null,
          error: {
            __typename: "UnavailableError",
            message: "This installation cannot release builds.",
          },
        },
      },
    },
  });
  expect(await (await settings()).json()).toEqual(before);
  const readiness = await browser.get("/readyz");
  expect(readiness.status).toBe(200);
  expect(await readiness.json()).toMatchObject({ status: "ready" });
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
    const publish = publishMissingVersion();
    for (const [browser, code] of [
      [env.browser(), "UNAUTHENTICATED"],
      [admin.browser, "FORBIDDEN"],
    ] as const) {
      for (const document of [
        overview,
        `{storedSandbox(id:"${id}"){id}}`,
        ...mutations(),
        publish,
        publishHistory,
        releaseStatus,
        activeRelease,
      ]) {
        expect(await (await browser.graphql(document)).json()).toMatchObject({
          errors: [{ extensions: { code } }],
        });
      }
    }
    const colleague = await env.seed.employee();
    expect(
      (await slotAgent.browser.post("/api/auth/act-as", { employeeId: colleague.id })).status,
    ).toBe(200);
    for (const query of [publish, publishHistory, releaseStatus, activeRelease]) {
      expect(await (await slotAgent.browser.graphql(query)).json()).toMatchObject({
        errors: [{ extensions: { code: "FORBIDDEN" } }],
      });
      const bearer = await fetch(new URL("/api/graphql", env.url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${slotAgent.accessToken}`,
        },
        body: JSON.stringify({ query }),
      });
      expect(bearer.status).toBe(401);
      expect(await bearer.json()).toMatchObject({
        errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
      });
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

async function expectEmptyOverview(browser: Browser) {
  expect(await (await browser.graphql(overview)).json()).toEqual({
    data: {
      sandboxes: {
        release: "1.0",
        slots: [{ slot: "AGENT", readout: "SLOT_NOT_SET_UP" }],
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
    `restartSandbox(input:{id:${id}})`,
    `stopSandbox(id:${id})`,
    `openSandbox(id:${id})`,
    `deleteSandbox(id:${id})`,
  ].map((field) => `mutation {sandboxes { result: ${field} { ${error} } }}`);
}

function publishMissingVersion() {
  const input = `sandboxId: "${randomUUID()}", runId: "${randomUUID()}", buildDigest: "sha256:${"1".repeat(64)}"`;
  return `mutation { sandboxes { publishVersion(input: {${input}}) { attempt { id } ${error} } } }`;
}
