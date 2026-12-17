import { seedItem, seedAsset } from "@getbroccoli/module-example/testing";
import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";

import {
  calendarDate,
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  exampleTest,
  notFound,
  openItems,
  signInEmployee,
  startScreenRun,
  test,
} from "#test/support";

exampleTest("lists Items, in the menu, Checklist and Warranty to an employee", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.graphql(menuQuery);

  expect(await response.json()).toEqual({
    data: {
      manualProcesses: [
        {
          id: "acme.example/items",
          moduleId: "acme.example",
          key: "items",
          layout: "FULL_SCREEN",
          menu: { label: "Items", position: 10 },
        },
        {
          id: "acme.example/checklist",
          moduleId: "acme.example",
          key: "checklist",
          layout: "WITH_NAVIGATION",
          menu: null,
        },
        {
          id: "acme.example/warranty",
          moduleId: "acme.example",
          key: "warranty",
          layout: "WITH_NAVIGATION",
          menu: null,
        },
      ],
    },
  });
});

test("lists no manual processes without the example module", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.graphql(menuQuery);

  expect(await response.json()).toEqual({ data: { manualProcesses: [] } });
});

test("cannot start Items without the example module", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  expect(await startScreenRun(browser)).toEqual({ screenRun: null, error: notFound() });
});

exampleTest("opens the Items today board at the first step", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const before = todayInLondon();

  const { screenRun, error } = await startScreenRun(browser);
  const after = todayInLondon();

  expect(error).toBeNull();
  expect(screenRun).toMatchObject({
    id: expect.any(String) as unknown,
    process: { id: "acme.example/items", layout: "FULL_SCREEN" },
    page: { stepKey: "board", title: "Items today" },
  });
  const spec = screenRun!.page.specJson;
  const page = spec.elements[spec.root]!;
  expect(page).toMatchObject({ type: "Page", props: { title: "Items today" } });
  expect(page.children).toContain("items");
  expect(spec.elements.items?.type).toBe("RecordList");
  expect(page.children.map((id) => spec.elements[id])).toContainEqual(
    expect.objectContaining({
      type: "RecordList",
      props: expect.objectContaining({
        recordType: "acme.example.Item",
        columns: ["asset", "assignee", "status", "cost"],
        filter: expect.toBeOneOf(
          [before, after].map((date) => [{ field: "date", from: date, to: date }]),
        ) as unknown,
      }) as unknown,
    }),
  );
});

exampleTest.for([
  { name: "Ana", profiles: ["acme.example.COORDINATOR"], seesOther: true },
  { name: "Sam", profiles: [], seesOther: false },
])(
  "returns today's board columns for the items $name may read",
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
    const asset = await seedAsset(orm, { name: "Asset 1" });
    const own = await seedItem(orm, {
      reference: "I-1",
      date: today,
      assigneeId: viewer.id,
      assetId: asset,
      status: "active",
    });
    const unassigned = await seedItem(orm, { reference: "I-2", date: today });
    const otherItem = await seedItem(orm, {
      reference: "I-3",
      date: today,
      assigneeId: other.id,
      status: "done",
    });
    await seedItem(orm, { reference: "I-4", date: addDays(today, 1) });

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
      {
        node: { id: own, valuesJson: { asset, assignee: viewer.id, status: "active", cost: null } },
      },
      {
        node: {
          id: unassigned,
          valuesJson: { asset: null, assignee: null, status: "planned", cost: null },
        },
      },
      ...(seesOther
        ? [
            {
              node: {
                id: otherItem,
                valuesJson: { asset: null, assignee: other.id, status: "done", cost: null },
              },
            },
          ]
        : []),
    ];
    const body = (await response.json()) as { data: { records: { edges: unknown[] } } };
    expect(body).toEqual({ data: { records: { edges: expect.arrayContaining(rows) as unknown } } });
    expect(body.data.records.edges).toHaveLength(rows.length);
  },
);

exampleTest("starts Items about an item assigned to the employee", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const recordId = await seedItem(databaseFor(env), { reference: "I-1", assigneeId: sam.id });

  expect(await startScreenRun(sam.browser, { recordId })).toMatchObject({
    screenRun: { process: { id: "acme.example/items" }, id: expect.any(String) as unknown },
    error: null,
  });
});

exampleTest("cannot start Items about another assignee's item", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const other = await env.seed.employee();
  const recordId = await seedItem(databaseFor(env), { reference: "I-2", assigneeId: other.id });

  expect(await startScreenRun(sam.browser, { recordId })).toEqual({
    screenRun: null,
    error: notFound(),
  });
});

exampleTest.for([
  { reason: "a missing item", input: { recordId: "00000000-0000-4000-8000-000000000001" } },
  { reason: "a malformed item id", input: { recordId: "x" } },
  { reason: "an unknown process", input: { processKey: "missing" } },
  { reason: "an unknown module", input: { moduleId: "acme.missing" } },
])("returns NotFoundError for $reason", async ({ input }, { env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  expect(await startScreenRun(browser, input)).toEqual({ screenRun: null, error: notFound() });
});

exampleTest(
  "opening and closing Items leaves process runs, step progress, tasks and history unchanged",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Sam");
    const orm = databaseFor(env);
    const before = await counts(orm);

    const id = await openItems(browser);
    expect(await counts(orm)).toEqual(before);
    expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: id, error: null });
    expect(await counts(orm)).toEqual(before);
  },
);

exampleTest("returns the closed screen run id only on the first close", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");
  const id = await openItems(browser);

  expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: id, error: null });
  expect(await closeScreenRun(browser, id)).toEqual({ closedScreenRunId: null, error: notFound() });
});

exampleTest("keeps a screen run for its starter when someone else closes it", async ({ env }) => {
  await env.seed.owner();
  const sam = await signInEmployee(env, "Sam");
  const ana = await signInEmployee(env, "Ana");
  const id = await openItems(sam.browser);

  expect(await closeScreenRun(ana.browser, id)).toEqual({
    closedScreenRunId: null,
    error: notFound(),
  });
  expect(await closeScreenRun(sam.browser, id)).toEqual({ closedScreenRunId: id, error: null });
});

const menuQuery = "{ manualProcesses { id moduleId key layout menu { label position } } }";
