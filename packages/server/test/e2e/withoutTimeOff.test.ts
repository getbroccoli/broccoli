import { randomUUID } from "node:crypto";
import { createLiveSettingsExporter, prepareSandbox } from "@getbroccoli/api";
import { sql } from "drizzle-orm";

import {
  approveReviewedImport,
  callMcpMethod,
  callMcpTool,
  connectAgent,
  connectDatabase,
  createLogger,
  expect,
  optionalModules,
  registerAgentClient,
  sandboxRows,
  tempSandboxFolder,
  testSandboxDatabases,
  saveTermsWeek,
  test,
  TestEnv,
  TEST_OWNER,
} from "#test/support";

const withoutTimeOff = test.extend<{ env: TestEnv }>({
  // eslint-disable-next-line no-empty-pattern -- Vitest reads fixture dependencies from this pattern.
  env: async ({}, use) => {
    const env = await TestEnv.start({ modules: optionalModules({ timeOff: false }) });
    try {
      await use(env);
    } finally {
      await env.stop();
    }
  },
});

withoutTimeOff("a build without time off lists its modules without time off", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql("{ enabledModules { id } }");

  const { data } = (await response.json()) as { data: { enabledModules: { id: string }[] } };
  expect(data.enabledModules).toContainEqual({ id: "employees" });
  expect(data.enabledModules).not.toContainEqual({ id: "timeOff" });
  await expectNoTimeOffTable(env);
});

withoutTimeOff(
  "an owner cannot create time off for an employee without the time off module",
  async ({ env }) => {
    const { browser } = await env.signInAsOwner();
    const employee = await env.seed.employee();

    const response = await browser.graphql(
      `query($id: ID!) { employee(id: $id) { canCreate(recordType: "TIME_OFF") } }`,
      { id: employee.id },
    );

    expect(await response.json()).toEqual({ data: { employee: { canCreate: "NOT_ALLOWED" } } });
  },
);

withoutTimeOff(
  "prepares terms and sample people when the release omits Time off",
  async ({ env }) => {
    const logger = createLogger("silent");
    const source = connectDatabase(env.db.url, logger);
    const owner = await env.seed.owner({});
    const termsId = await env.seed.terms("Terms without Time off");
    const databases = testSandboxDatabases(env.db.url);
    const id = randomUUID();
    await databases.create(id, "demo-password");
    const url = databases.roleUrl(id, "demo-password");
    try {
      await expectNoTimeOffTable(env);
      const seed = await createLiveSettingsExporter(source.orm)();
      expect(seed).not.toHaveProperty("timeOff");
      await prepareSandbox({
        seed,
        databaseUrl: url,
        dataDir: await tempSandboxFolder(),
        ownerUserId: owner.user!.userId,
        modules: optionalModules({ timeOff: false }),
        release: "1.0",
        logger,
      });
      expect(await sandboxRows(url, "select name from terms where id=$1", [termsId])).toEqual([
        { name: "Terms without Time off" },
      ]);
      expect(
        await sandboxRows(url, "select count(*)::int as n from employees where is_demo"),
      ).toEqual([{ n: 40 }]);
      expect(
        await sandboxRows(url, "select to_regclass('public.time_off_types') as types"),
      ).toEqual([{ types: null }]);
    } finally {
      await source.close();
    }
  },
);

withoutTimeOff("restarting a build without time off leaves its table absent", async ({ env }) => {
  await env.restart();

  await expectNoTimeOffTable(env);
});

withoutTimeOff("a build without time off has no time off API", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql("mutation { timeOff { __typename } }");

  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    errors: [
      {
        message: expect.stringContaining('Cannot query field "timeOff"') as unknown,
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      },
    ],
  });
});

withoutTimeOff("the demo starts and exits without time off", async ({ env }) => {
  const { browser } = await env.startDemo();
  const people = await browser.graphql("{ employees(first: 1) { edges { node { id } } } }");
  expect(await people.json()).toMatchObject({
    data: { employees: { edges: [{ node: { id: expect.any(String) as unknown } }] } },
  });

  const response = await browser.post("/api/auth/setup/demo/reset", undefined);

  expect(response.status).toBe(200);
  const setup = await browser.graphql("{ setup { step holder } }");
  expect(await setup.json()).toEqual({ data: { setup: { step: "COMPANY", holder: "YOU" } } });
});

withoutTimeOff(
  "setup completes without time off and refuses a time off choice",
  async ({ env }) => {
    const browser = await env.startSetupAtImport();
    expect(await (await approveReviewedImport(browser)).json()).toMatchObject({
      data: { imports: { approve: { error: null } } },
    });

    const refused = await browser.post("/api/auth/setup", {
      ...TEST_OWNER,
      timeOff: {
        terms: [
          {
            bankHolidayCalendar: "england_and_wales",
            workingWeek: "monday_to_friday_7_5_hours",
            annualLeavePolicyKey: "uk_statutory_minimum",
          },
        ],
        locationTerms: [],
      },
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "timeOff", code: "not_offered" }],
    });

    const completed = await browser.post("/api/auth/setup", {
      ...TEST_OWNER,
      ownerName: { firstName: "First", lastName: "Last" },
    });

    expect(completed.status).toBe(200);
    const setup = await browser.graphql("{ setup { step } }");
    expect(await setup.json()).toEqual({ data: { setup: { step: "DONE" } } });
  },
);

withoutTimeOff("terms publish their working week without time off", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const id = await env.seed.defaultTermsId();
  const terms = await browser.graphql("query($id: ID!) { terms(id: $id) { earliestChange } }", {
    id,
  });
  const { data } = (await terms.json()) as { data: { terms: { earliestChange: string } } };
  const from = data.terms.earliestChange;
  const week = await saveTermsWeek(browser, id);

  const response = await browser.graphql(
    `mutation($id: ID!, $versionId: ID!, $revision: Int!, $from: Date!) {
      employees { publishTerms(input: {
        termsId: $id, versions: [{ id: $versionId, revision: $revision }],
        startDate: $from, owners: [{ termsId: $id }]
      }) {
        terms { id hasUnpublishedChanges workingWeek { startDate mondayMinutes fridayMinutes } }
        error { __typename }
      } }
    }`,
    { id, versionId: week.id, revision: week.revision, from },
  );

  expect(await response.json()).toEqual({
    data: {
      employees: {
        publishTerms: {
          terms: {
            id,
            hasUnpublishedChanges: false,
            workingWeek: [{ startDate: from, mondayMinutes: 480, fridayMinutes: 0 }],
          },
          error: null,
        },
      },
    },
  });
});

withoutTimeOff("an agent is offered no leave tools without time off", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const clientId = await registerAgentClient(env, "Test client");
  const { accessToken } = await connectAgent(env, browser, { clientId });

  const initialized = await callMcpMethod(env, accessToken, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "Test client", version: "1" },
  });
  const listed = await callMcpMethod(env, accessToken, "tools/list");

  expect(initialized.status).toBe(200);
  const { result: discovery } = (await initialized.json()) as {
    result: { instructions: string };
  };
  expect(discovery.instructions).toContain("who_am_i");
  expect(discovery.instructions).not.toMatch(/my_leave_balance|preview_leave|request_leave/);
  expect(listed.status).toBe(200);
  const { result } = (await listed.json()) as { result: { tools: { name: string }[] } };
  const names = result.tools.map(({ name }) => name);
  expect(names).toContain("who_am_i");
  expect(names).not.toContain("my_leave_balance");
  expect(names).not.toContain("preview_leave");
  expect(names).not.toContain("request_leave");
});

withoutTimeOff(
  "a read-only agent calling a leave tool without time off is not asked for more access",
  async ({ env }) => {
    const { browser } = await env.signInAsOwner();
    const clientId = await registerAgentClient(env, "Read client");
    const { accessToken } = await connectAgent(env, browser, {
      clientId,
      scope: "broccoli:read offline_access",
    });

    const response = await callMcpTool(env, accessToken, "request_leave");

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
  },
);

test("a build lists time off among its modules", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql("{ enabledModules { id } }");

  const { data } = (await response.json()) as { data: { enabledModules: { id: string }[] } };
  expect(data.enabledModules).toContainEqual({ id: "timeOff" });
});

async function expectNoTimeOffTable(env: TestEnv) {
  const database = connectDatabase(env.db.url, createLogger("silent"));
  try {
    const tables = await database.orm.execute(
      sql`select to_regclass('public.time_off') as time_off`,
    );
    expect(tables.rows).toEqual([{ time_off: null }]);
  } finally {
    await database.close();
  }
}
