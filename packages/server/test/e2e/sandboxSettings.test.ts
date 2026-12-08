import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { configuredCandidateAdmission, selfHostedSlots } from "@broccoli/api";
import {
  createSandboxService,
  demoSandbox,
  expect,
  sandboxAgentTest,
  SYSTEM,
  TEST_OWNER,
  storeSandboxExample,
  user,
  type Browser,
} from "#test/support";

const fields =
  "id name slot startingData release createdBy createdByAgent lastUsedAt packages { module version digest } run { id state endReason startedAt endedAt }";
const error = "error { __typename ... on Error { message } }";
const create = `mutation($input: CreateSandboxInput!) { sandboxes { createSandbox(input: $input) { sandbox { ${fields} } ${error} } } }`;
const restart = `mutation($input: RestartSandboxInput!) { sandboxes { restartSandbox(input: $input) { sandbox { ${fields} } ${error} } } }`;
const stop = `mutation($id: ID!) { sandboxes { stopSandbox(id: $id) { sandbox { run { id state endReason endedAt } } ${error} } } }`;
const reset = `mutation($id: ID!) { sandboxes { resetSandbox(id: $id) { sandbox { ${fields} } ${error} } } }`;
const remove = `mutation($id: ID!) { sandboxes { deleteSandbox(id: $id) { sandboxId ${error} } } }`;
const open = `mutation($id: ID!) { sandboxes { openSandbox(id: $id) { url ${error} } } }`;
const stored = `query($id: ID!) { storedSandbox(id: $id) { ${fields} } }`;
const overview = `{ sandboxes { release slots { slot url readout sharedSite } items { ${fields} } packages { id module version digest submittedAt submittedBy } } }`;
const input = { name: "People demo", startingData: "DEMO_DATA" } as const;
const runUrl = "https://*.pages.dev";

const test = sandboxAgentTest.extend<{ browser: Browser }>({
  browser: async ({ env, live }, use) => {
    const admission = configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: "https://live.test",
      peopleSandboxRunUrl: runUrl,
    });
    const composition = selfHostedSlots({
      slots: [],
      release: live.dependencies.release,
      admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    await env.restart({
      sandboxSlots: {
        readouts: composition.readouts,
        sandboxes: (core) =>
          createSandboxService({
            ...live.dependencies,
            transact: core.transact,
            admission,
            runUrls: { PEOPLE: runUrl },
          }),
        // The fixture runs preparation explicitly on the test database.
        slots: (core) => ({ ...composition.slots(core), jobs: {} }),
      },
    });
    await use((await env.signIn(TEST_OWNER)).browser);
  },
});

test("Settings lists every stored sandbox newest first and the available packages", async ({
  browser,
  live,
}) => {
  const agent = await live.start();
  const { entry, packageId } = await storeSandboxExample(live);
  const added = await browser.graphql(create, { input: { ...input, packageIds: [packageId] } });
  const pkg = { module: entry.moduleId, version: entry.version, digest: entry.digest };
  expect(await added.json()).toMatchObject({
    data: {
      sandboxes: {
        createSandbox: { sandbox: { ...input, slot: "PEOPLE", packages: [pkg] }, error: null },
      },
    },
  });
  const result = await (await browser.graphql(overview)).json();
  expect(result).toMatchObject({
    data: {
      sandboxes: {
        release: live.dependencies.release,
        slots: [
          { slot: "AGENT", readout: "RUNNER_NOT_CONNECTED", sharedSite: false },
          { slot: "PEOPLE", url: runUrl, readout: "RUNNER_NOT_CONNECTED", sharedSite: false },
        ],
        packages: [
          { id: packageId, ...pkg, submittedAt: expect.any(String) as string, submittedBy: "User" },
        ],
        items: [
          {
            ...input,
            slot: "PEOPLE",
            createdBy: "User",
            createdByAgent: false,
            packages: [pkg],
            run: { state: "PREPARING" },
          },
          {
            id: agent.sandboxId,
            name: demoSandbox.name,
            slot: "AGENT",
            createdByAgent: true,
            packages: [],
            run: { id: agent.runId },
          },
        ],
      },
    },
  });
  expect(await (await browser.graphql(stored, { id: agent.sandboxId })).json()).toMatchObject({
    data: {
      storedSandbox: { id: agent.sandboxId, createdByAgent: true, run: { id: agent.runId } },
    },
  });
});

test("Settings lists a package uploader without a name by email", async ({
  browser,
  live,
  orm,
}) => {
  const { packageId } = await storeSandboxExample(live);
  const { userId, email } = live.owner.user!;
  await orm.update(user).set({ name: "" }).where(eq(user.id, userId));

  const result = await (await browser.graphql(overview)).json();

  expect(result).toMatchObject({
    data: { sandboxes: { packages: [{ id: packageId, submittedBy: email }] } },
  });
});

test("creating a people sandbox replaces the named run", async ({ browser, live }) => {
  const first = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  const result = await browser.graphql(create, { input: { ...input, replaceRunId: first.runId } });
  expect(await result.json()).toMatchObject({
    data: {
      sandboxes: {
        createSandbox: {
          sandbox: { slot: "PEOPLE", packages: [], run: { state: "PREPARING" } },
          error: null,
        },
      },
    },
  });
  expect((await live.service.read(live.owner, first.sandboxId)).run?.endReason).toBe("SLOT_TAKEN");
});

test("restarting a stored people sandbox can replace the occupant and choose a package", async ({
  browser,
  live,
}) => {
  const first = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  await live.service.stop(live.owner, first);
  const occupant = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  const { entry, packageId } = await storeSandboxExample(live);
  const result = await browser.graphql(restart, {
    input: { id: first.sandboxId, replaceRunId: occupant.runId, packageIds: [packageId] },
  });
  expect(await result.json()).toMatchObject({
    data: {
      sandboxes: {
        restartSandbox: {
          sandbox: {
            id: first.sandboxId,
            packages: [{ module: entry.moduleId, version: entry.version, digest: entry.digest }],
            run: { state: "PREPARING" },
          },
          error: null,
        },
      },
    },
  });
  expect((await live.service.read(live.owner, occupant.sandboxId)).run?.endReason).toBe(
    "SLOT_TAKEN",
  );
});

test("resetting a people sandbox starts a fresh run of the same build", async ({
  browser,
  live,
}) => {
  const first = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  const result = await browser.graphql(reset, { id: first.sandboxId });
  expect(await result.json()).toMatchObject({
    data: {
      sandboxes: {
        resetSandbox: {
          sandbox: {
            id: first.sandboxId,
            name: demoSandbox.name,
            packages: [],
            run: { state: "PREPARING" },
          },
          error: null,
        },
      },
    },
  });
  expect((await live.service.read(live.owner, first.sandboxId)).run?.id).not.toBe(first.runId);
});

test("opening a ready people sandbox uses the current run's dedicated site", async ({
  browser,
  live,
}) => {
  const first = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  await live.prepare(first.runId);
  const claim = await live.control.claim(SYSTEM, "PEOPLE");
  await live.control.reportRunState(SYSTEM, claim!.credential, { state: "READY" });
  const result = (await (await browser.graphql(open, { id: first.sandboxId })).json()) as {
    data: { sandboxes: { openSandbox: { url: string; error: unknown } } };
  };
  const payload = result.data.sandboxes.openSandbox;
  expect(payload.error).toBeNull();
  const link = new URL(payload.url);
  expect(link.origin + link.pathname).toBe(`https://${first.runId}.pages.dev/sign-in`);
  expect(link.hash.length).toBeGreaterThan(1);
});

test("the owner can stop and delete an agent's sandbox", async ({ browser, live }) => {
  const { sandboxId: id, runId } = await live.start();
  const stopped = await (await browser.graphql(stop, { id })).json();
  expect(stopped).toMatchObject({
    data: {
      sandboxes: {
        stopSandbox: {
          sandbox: { run: { id: runId, state: "ENDED", endReason: "STOPPED_BY_PERSON" } },
          error: null,
        },
      },
    },
  });
  expect(await (await browser.graphql(stop, { id })).json()).toEqual(stopped);
  expect(await (await browser.graphql(remove, { id })).json()).toEqual({
    data: { sandboxes: { deleteSandbox: { sandboxId: id, error: null } } },
  });
  expect(await (await browser.graphql(stored, { id })).json()).toEqual({
    data: { storedSandbox: null },
  });
});

test("restarting or resetting an agent's sandbox returns a GraphQL permission error", async ({
  browser,
  live,
}) => {
  const { sandboxId: id } = await live.start();
  for (const [query, variables] of [
    [restart, { input: { id } }],
    [reset, { id }],
  ] as const) {
    expect(await (await browser.graphql(query, variables)).json()).toMatchObject({
      errors: [
        {
          extensions: { code: "FORBIDDEN" },
          message: "This is an agent's sandbox; only that agent restarts or changes it.",
        },
      ],
    });
  }
});

test("a stale replacement returns a conflict payload and leaves the people slot occupied", async ({
  browser,
  live,
}) => {
  const first = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  const result = await browser.graphql(create, { input: { ...input, replaceRunId: randomUUID() } });
  expect(await result.json()).toEqual({
    data: {
      sandboxes: {
        createSandbox: {
          sandbox: null,
          error: {
            __typename: "ConflictError",
            message: "The people slot is busy; stop its sandbox first.",
          },
        },
      },
    },
  });
  expect((await live.service.read(live.owner, first.sandboxId)).run?.id).toBe(first.runId);
});

test("Act as blocks opening and stopping a sandbox", async ({ browser, env, live }) => {
  const ids = await live.start();
  const employee = await env.seed.employee();
  expect((await browser.post("/api/auth/act-as", { employeeId: employee.id })).status).toBe(200);
  for (const mutation of [open, stop]) {
    expect(await (await browser.graphql(mutation, { id: ids.sandboxId })).json()).toMatchObject({
      errors: [
        { message: "Stop acting as someone else to do this.", extensions: { code: "FORBIDDEN" } },
      ],
    });
  }
});

test("opening a preparing sandbox returns a conflict", async ({ browser, live }) => {
  const { sandboxId: id } = await live.service.start(live.owner, {
    ...demoSandbox,
    slot: "PEOPLE",
  });
  expect(await (await browser.graphql(open, { id })).json()).toEqual({
    data: {
      sandboxes: {
        openSandbox: {
          url: null,
          error: {
            __typename: "ConflictError",
            message: "The sandbox isn't running yet.",
          },
        },
      },
    },
  });
});
