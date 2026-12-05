import { randomUUID } from "node:crypto";
import { selfHostedSlots } from "@broccoli/api";
import {
  createBrowser,
  demoSandbox,
  expect,
  preparedSandboxTest,
  sandboxGraphql,
  sandboxHost,
  sandboxSignIn,
  signSandboxTicket,
  sandboxes,
  sandboxRuns,
  sandboxTest,
  startTestBroccoliServer,
  SYSTEM,
  TEST_OWNER,
  TestSeed,
  waitForStartup,
  type Browser,
} from "#test/support";

const fields =
  "id name slot startingData release createdBy createdByAgent lastUsedAt run { id state endReason startedAt endedAt }";
const error = "error { __typename ... on Error { message } }";
const overview = `{ sandboxes { release slots { slot url readout } items { ${fields} } } }`;
const stored = `query($id: ID!) { storedSandbox(id: $id) { ${fields} } }`;
const create = `mutation($input: CreateSandboxInput!) { sandboxes { createSandbox(input: $input) { sandbox { ${fields} } ${error} } } }`;
const stop = `mutation($id: ID!) { sandboxes { stopSandbox(id: $id) { sandbox { ${fields} } ${error} } } }`;
const open = `mutation($id: ID!) { sandboxes { openSandbox(id: $id) { url ${error} } } }`;
const input = { name: "People demo", startingData: "DEMO_DATA" } as const;

const test = sandboxTest.extend<{ url: string; ownerBrowser: Browser }>({
  url: async ({ databaseUrl, live }, use) => {
    const compose = selfHostedSlots({
      slots: [],
      sandboxUrls: {},
      release: live.dependencies.release,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    const server = await startTestBroccoliServer(databaseUrl, {
      // The real sandbox service uses this checkout's Postgres. Each test advances its jobs explicitly.
      slots: (core) => ({ ...compose(core), sandboxes: live.service, jobs: {} }),
    });
    try {
      expect((await waitForStartup(server)).httpStatus).toBe(200);
      await use(server.url);
    } finally {
      await server.stop();
    }
  },
  ownerBrowser: async ({ url }, use) => {
    const browser = createBrowser(url);
    expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
    await use(browser);
  },
});

test("the owner sees both slots and every sandbox newest first, including an agent's", async ({
  ownerBrowser,
  url,
  live,
  orm,
}) => {
  const agent = await live.start();
  await live.prepare(agent.runId);
  const claim = await live.control.claim(SYSTEM, "AGENT");
  await live.control.reportRunState(SYSTEM, "AGENT", claim!.credential, { state: "READY" });
  const people = await live.service.start(live.owner, {
    ...input,
    slot: "PEOPLE",
  });
  const expected = (ids: typeof agent, slot: string, name: string, state: string) => ({
    id: ids.sandboxId,
    slot,
    name,
    startingData: "DEMO_DATA",
    release: live.dependencies.release,
    createdBy: "Demo Owner",
    createdByAgent: slot === "AGENT",
    lastUsedAt: expect.any(String) as string,
    run: {
      id: ids.runId,
      state,
      endReason: null,
      startedAt: expect.any(String) as string,
      endedAt: null,
    },
  });
  const result = await (await ownerBrowser.graphql(overview)).json();
  const agentSummary = expected(agent, "AGENT", demoSandbox.name, "READY");
  expect(result).toEqual({
    data: {
      sandboxes: {
        release: live.dependencies.release,
        slots: [
          {
            slot: "AGENT",
            url: new URL(url).origin.replace(/:\d+$/, ":8082"),
            readout: "RUNNER_NOT_CONNECTED",
          },
          {
            slot: "PEOPLE",
            url: new URL(url).origin.replace(/:\d+$/, ":8081"),
            readout: "RUNNER_NOT_CONNECTED",
          },
        ],
        items: [expected(people, "PEOPLE", input.name, "PREPARING"), agentSummary],
      },
    },
  });
  const one = await (await ownerBrowser.graphql(stored, { id: agent.sandboxId })).json();
  expect(one).toEqual({ data: { storedSandbox: agentSummary } });
  const body = JSON.stringify([result, one]);
  const secrets = await orm.select({ encrypted: sandboxes.secrets }).from(sandboxes);
  const hashes = await orm.select({ hash: sandboxRuns.credentialHash }).from(sandboxRuns);
  const values = [
    claim!.credential,
    ...hashes.flatMap((row) => (row.hash ? [row.hash] : [])),
    ...secrets.map((row) => row.encrypted),
  ];
  for (const value of values) expect(body.includes(value)).toBe(false);
  const opened = await (await ownerBrowser.graphql(open, { id: agent.sandboxId })).json();
  expect(opened).toMatchObject({
    data: {
      sandboxes: {
        openSandbox: { url: expect.stringMatching(/:8082\/sign-in#.+$/) as string, error: null },
      },
    },
  });
  const stopped = await (await ownerBrowser.graphql(stop, { id: agent.sandboxId })).json();
  expect(stopped).toMatchObject({
    data: {
      sandboxes: {
        stopSandbox: {
          sandbox: { id: agent.sandboxId, run: { endReason: "STOPPED_BY_PERSON" } },
          error: null,
        },
      },
    },
  });
});

test("the owner creates, opens and stops a people sandbox", async ({ ownerBrowser, live }) => {
  const made = await (await ownerBrowser.graphql(create, { input })).json();
  expect(made).toMatchObject({
    data: {
      sandboxes: {
        createSandbox: {
          sandbox: { ...input, slot: "PEOPLE", createdByAgent: false, run: { state: "PREPARING" } },
          error: null,
        },
      },
    },
  });
  const { data } = made as {
    data: { sandboxes: { createSandbox: { sandbox: { id: string; run: { id: string } } } } };
  };
  const { id, run } = data.sandboxes.createSandbox.sandbox;
  const waiting = await (await ownerBrowser.graphql(open, { id })).json();
  expect(waiting).toEqual({
    data: {
      sandboxes: {
        openSandbox: {
          url: null,
          error: { __typename: "ConflictError", message: "The sandbox isn't running yet." },
        },
      },
    },
  });
  await live.prepare(run.id);
  const claim = await live.control.claim(SYSTEM, "PEOPLE");
  await live.control.reportRunState(SYSTEM, "PEOPLE", claim!.credential, { state: "READY" });
  expect(await (await ownerBrowser.graphql(open, { id })).json()).toEqual({
    data: {
      sandboxes: {
        openSandbox: { url: expect.stringMatching(/:8081\/sign-in#.+$/) as string, error: null },
      },
    },
  });
  const stopped = await (await ownerBrowser.graphql(stop, { id })).json();
  expect(stopped).toMatchObject({
    data: {
      sandboxes: {
        stopSandbox: {
          sandbox: { id, run: { id: run.id, state: "ENDED", endReason: "STOPPED_BY_PERSON" } },
          error: null,
        },
      },
    },
  });
  expect(await (await ownerBrowser.graphql(stop, { id })).json()).toEqual(stopped);
});

test("a missing sandbox reads as null and stopping it returns a not-found payload", async ({
  ownerBrowser,
}) => {
  const id = randomUUID();
  expect(await (await ownerBrowser.graphql(stored, { id })).json()).toEqual({
    data: { storedSandbox: null },
  });
  expect(await (await ownerBrowser.graphql(stop, { id })).json()).toEqual({
    data: {
      sandboxes: {
        stopSandbox: {
          sandbox: null,
          error: { __typename: "NotFoundError", message: "This sandbox doesn't exist." },
        },
      },
    },
  });
});

test("creating a sandbox from unavailable data returns its reason", async ({ ownerBrowser }) => {
  const response = await ownerBrowser.graphql(create, {
    input: { ...input, startingData: "FULL_SNAPSHOT" },
  });
  expect(await response.json()).toEqual({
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
});

test("sandbox queries and mutations require an owner session", async ({ url, orm }) => {
  const admin = { email: "admin@example.com", password: TEST_OWNER.password };
  await new TestSeed(orm).user({ ...admin, permissionProfiles: ["ADMIN"] });
  const signedIn = createBrowser(url);
  expect((await signedIn.post("/api/auth/sign-in/email", admin)).status).toBe(200);
  const id = randomUUID();
  for (const [browser, code] of [
    [createBrowser(url), "UNAUTHENTICATED"],
    [signedIn, "FORBIDDEN"],
  ] as const) {
    for (const [query, variables] of [
      [overview, {}],
      [stored, { id }],
      [create, { input }],
      [open, { id }],
      [stop, { id }],
    ] as const) {
      expect(await (await browser.graphql(query, variables)).json()).toMatchObject({
        errors: [{ extensions: { code } }],
      });
    }
  }
});

test("an owner acting as an employee cannot stop a sandbox", async ({
  ownerBrowser,
  live,
  orm,
}) => {
  const { sandboxId } = await live.start();
  const employee = await new TestSeed(orm).employee();
  expect((await ownerBrowser.post("/api/auth/act-as", { employeeId: employee.id })).status).toBe(
    200,
  );
  expect(await (await ownerBrowser.graphql(stop, { id: sandboxId })).json()).toMatchObject({
    errors: [
      { message: "Stop acting as someone else to do this.", extensions: { code: "FORBIDDEN" } },
    ],
  });
});

preparedSandboxTest(
  "the signed-in sandbox owner gets the live-only refusal on every settings field",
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
    const id = JSON.stringify(prepared.sandboxId);
    const message = "Sandboxes run only on live.";
    for (const document of [overview, `{ storedSandbox(id: ${id}) { id } }`]) {
      expect(await query(document)).toMatchObject({
        errors: [{ message, extensions: { code: "UNAVAILABLE" } }],
      });
    }
    for (const field of [
      `createSandbox(input: {name: "Demo", startingData: DEMO_DATA})`,
      `stopSandbox(id: ${id})`,
      `openSandbox(id: ${id})`,
    ]) {
      expect(await query(`mutation { sandboxes { result: ${field} { ${error} } } }`)).toEqual({
        data: { sandboxes: { result: { error: { __typename: "UnavailableError", message } } } },
      });
    }
  },
);
