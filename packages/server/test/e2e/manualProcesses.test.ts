import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import { seedJob, seedTruck } from "@broccoli/module-fleet/testing";
import { addDays, todayInLondon } from "@broccoli/sdk/dates";
import type { Orm } from "@broccoli/sdk/db";

import {
  type Browser,
  calendarDate,
  connectDatabase,
  createLogger,
  expect,
  fleetTest,
  signInEmployee,
  test,
  type TestEnv,
} from "#test/support";

fleetTest("lists Dispatch in the signed-in employee's menu", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.graphql(menuQuery);

  expect(await response.json()).toEqual({
    data: {
      manualProcesses: [
        {
          id: "acme.fleet/dispatch",
          moduleId: "acme.fleet",
          key: "dispatch",
          layout: "FULL_SCREEN",
          menu: { label: "Dispatch", position: 10 },
        },
      ],
    },
  });
});

test("lists no manual processes without Fleet", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.graphql(menuQuery);

  expect(await response.json()).toEqual({ data: { manualProcesses: [] } });
});

fleetTest("opens Dispatch with its full-screen layout", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const result = await startScreenRun(browser);

  expect(result).toMatchObject({ screenRun: { process: { layout: "FULL_SCREEN" } }, error: null });
});

test("cannot start Dispatch without Fleet", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  expect(await startScreenRun(browser)).toEqual({ screenRun: null, error: notFound() });
});

fleetTest("opens the Jobs today board at the first step of Dispatch", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const before = todayInLondon();

  const { screenRun, error } = await startScreenRun(browser);
  const after = todayInLondon();

  expect(error).toBeNull();
  expect(screenRun).toMatchObject({
    id: expect.any(String) as unknown,
    process: { id: "acme.fleet/dispatch" },
    page: { stepKey: "board", title: "Jobs today" },
  });
  const spec = screenRun!.page.specJson;
  const page = spec.elements[spec.root]!;
  expect(page).toMatchObject({ type: "Page", props: { title: "Jobs today" } });
  expect(page.children.map((id) => spec.elements[id])).toContainEqual(
    expect.objectContaining({
      type: "RecordList",
      props: expect.objectContaining({
        recordType: "acme.fleet.Job",
        columns: ["truck", "driver", "status"],
        filter: expect.toBeOneOf(
          [before, after].map((date) => [{ field: "date", from: date, to: date }]),
        ) as unknown,
      }) as unknown,
    }),
  );
});

fleetTest.for([
  { name: "Ana", profiles: ["acme.fleet.DISPATCHER"], seesOther: true },
  { name: "Sam", profiles: [], seesOther: false },
])(
  "returns today's board columns for the jobs $name may read",
  async ({ name, profiles, seesOther }, { env }) => {
    await env.seed.owner();
    const viewer = await signInEmployee(env, name, profiles);
    const other = await env.seed.employee();
    const orm = databaseFor(env);
    const { screenRun, error } = await startScreenRun(viewer.browser);
    expect(error).toBeNull();
    const { root, elements } = screenRun!.page.specJson;
    const list = elements[root]!.children.map((id) => elements[id]).find(
      (child) => child?.type === "RecordList",
    );
    expect(list).toBeDefined();
    const { recordType, columns, filter } = list!.props;
    const today = calendarDate(filter.find(({ field }) => field === "date")!.from!);
    const truck = await seedTruck(orm, { plate: "ACME 1" });
    const own = await seedJob(orm, {
      reference: "J-1",
      date: today,
      driverId: viewer.id,
      truckId: truck,
      status: "driving",
    });
    const unassigned = await seedJob(orm, { reference: "J-2", date: today });
    const otherJob = await seedJob(orm, {
      reference: "J-3",
      date: today,
      driverId: other.id,
      status: "done",
    });
    await seedJob(orm, { reference: "J-4", date: addDays(today, 1) });

    const response = await viewer.browser.graphql(
      `query($recordType: ID!, $filter: [RecordFieldFilter!]!, $fields: [String!]!) {
    records(recordType: $recordType, filter: $filter, fields: $fields) {
      edges { node { id valuesJson } }
    }
  }`,
      {
        recordType,
        fields: columns,
        filter: filter.map(({ equals, in: inValues, from, to, ...condition }) => ({
          ...condition,
          equalsJson: equals,
          inJson: inValues,
          fromJson: from,
          toJson: to,
        })),
      },
    );

    const rows = [
      { node: { id: own, valuesJson: { truck, driver: viewer.id, status: "driving" } } },
      { node: { id: unassigned, valuesJson: { truck: null, driver: null, status: "planned" } } },
      ...(seesOther
        ? [
            {
              node: { id: otherJob, valuesJson: { truck: null, driver: other.id, status: "done" } },
            },
          ]
        : []),
    ];
    const body = (await response.json()) as { data: { records: { edges: unknown[] } } };
    expect(body).toEqual({ data: { records: { edges: expect.arrayContaining(rows) as unknown } } });
    expect(body.data.records.edges).toHaveLength(rows.length);
  },
);

fleetTest("starts Dispatch about a job the employee drives", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const recordId = await seedJob(databaseFor(env), { reference: "J-1", driverId: sam.id });

  expect(await startScreenRun(sam.browser, { recordId })).toMatchObject({
    screenRun: { process: { id: "acme.fleet/dispatch" }, id: expect.any(String) as unknown },
    error: null,
  });
});

fleetTest("cannot start Dispatch about another driver's job", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const other = await env.seed.employee();
  const recordId = await seedJob(databaseFor(env), { reference: "J-2", driverId: other.id });

  expect(await startScreenRun(sam.browser, { recordId })).toEqual({
    screenRun: null,
    error: notFound(),
  });
});

fleetTest.for([
  { reason: "a missing job", input: { recordId: "00000000-0000-4000-8000-000000000001" } },
  { reason: "a malformed job id", input: { recordId: "x" } },
  { reason: "an unknown process", input: { processKey: "missing" } },
  { reason: "an unknown module", input: { moduleId: "acme.missing" } },
])("returns NotFoundError for $reason", async ({ input }, { env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  expect(await startScreenRun(browser, input)).toEqual({ screenRun: null, error: notFound() });
});

fleetTest(
  "opening and closing Dispatch leaves process runs, step progress, tasks and history unchanged",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Sam");
    const orm = databaseFor(env);
    const before = await counts(orm);

    const id = await openDispatch(browser);
    expect(await counts(orm)).toEqual(before);
    expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: id, error: null });
    expect(await counts(orm)).toEqual(before);
  },
);

fleetTest("returns the closed screen run id only on the first close", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  const id = await openDispatch(browser);

  expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: id, error: null });
  expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: null, error: notFound() });
});

fleetTest("keeps a screen run for its starter when someone else closes it", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const ana = await signInEmployee(env, "Ana");
  const id = await openDispatch(sam.browser);

  expect(await closeScreenRun(ana.browser, id)).toEqual({
    closedScreenRunId: null,
    error: notFound(),
  });
  expect(await closeScreenRun(sam.browser, id)).toEqual({ closedScreenRunId: id, error: null });
});

const menuQuery = "{ manualProcesses { id moduleId key layout menu { label position } } }";

type BoardElement = { children: string[] } & (
  | { type: "Page" }
  | {
      type: "RecordList";
      props: {
        recordType: string;
        columns: string[];
        filter: { field: string; from?: string; to?: string; equals?: unknown; in?: unknown[] }[];
      };
    }
);

function notFound() {
  return { __typename: "NotFoundError", message: expect.any(String) as unknown };
}

async function startScreenRun(
  browser: Browser,
  input: { moduleId?: string; processKey?: string; recordId?: string } = {},
) {
  const response = await browser.graphql(
    `mutation($input: ScreenRunStartInput!) {
    processes { startScreenRun(input: $input) {
      screenRun { id process { id layout } page { stepKey title specJson } }
      error { __typename ... on Error { message } }
    } }
  }`,
    { input: { moduleId: "acme.fleet", processKey: "dispatch", ...input } },
  );
  const body = (await response.json()) as {
    data: {
      processes: {
        startScreenRun: {
          screenRun: {
            id: string;
            page: { specJson: { root: string; elements: Record<string, BoardElement> } };
          } | null;
          error: unknown;
        };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.startScreenRun;
}

async function openDispatch(browser: Browser) {
  const { screenRun, error } = await startScreenRun(browser);
  expect(error).toBeNull();
  expect(screenRun).toMatchObject({ id: expect.any(String) as unknown });
  return screenRun!.id;
}

async function closeScreenRun(browser: Browser, id: string) {
  const response = await browser.graphql(
    `mutation($input: ScreenRunCloseInput!) {
    processes { closeScreenRun(input: $input) {
      closedScreenRunId error { __typename ... on Error { message } }
    } }
  }`,
    { input: { id } },
  );
  const body = (await response.json()) as { data: { processes: { closeScreenRun: unknown } } };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.closeScreenRun;
}

function databaseFor(env: TestEnv) {
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  return database.orm;
}

async function counts(orm: Orm) {
  const result = await orm.execute(sql`
    select (select count(*) from process_runs) as runs,
           (select count(*) from process_run_step_progress) as steps,
           (select count(*) from tasks) as tasks,
           (select count(*) from record_history) as history
  `);
  return result.rows;
}
