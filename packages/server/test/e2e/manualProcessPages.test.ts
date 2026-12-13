import { onTestFinished } from "vitest";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import type {
  ManualProcessDeclaration,
  PageDeclaration,
  ProcessActionRegistration,
} from "@getbroccoli/sdk/processes";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";
import {
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  exampleTest,
  notFound,
  openItems,
  signInEmployee,
  startScreenRun,
  submitScreenRunResult,
  TestEnv,
  test,
} from "#test/support";

exampleTest(
  "Ana can pick an item, go back and pick another without storing process progress",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const orm = databaseFor(env);
    const date = todayInLondon();
    const itemA = await seedItem(orm, { reference: "I-1", date });
    const itemB = await seedItem(orm, { reference: "I-2", date });
    const before = await counts(orm);

    const { screenRun, error } = await startScreenRun(ana.browser);
    expect(error).toBeNull();
    expect(screenRun?.page).toMatchObject({
      visit: 1,
      stepKey: "board",
      stateJson: { me: ana.id, steps: {} },
    });
    const screenRunId = screenRun!.id;
    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId,
        visit: 1,
        result: "open",
        stateJson: { selected: { itemId: itemA } },
      }),
    ).toMatchObject({
      screenRun: {
        id: screenRunId,
        page: {
          visit: 2,
          stepKey: "item",
          title: "Item",
          stateJson: { steps: { board: { values: { itemId: itemA } } } },
        },
      },
      endedScreenRunId: null,
      error: null,
    });
    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId,
        visit: 2,
        result: "back",
        stateJson: {},
      }),
    ).toMatchObject({
      screenRun: { id: screenRunId, page: { visit: 3, stepKey: "board" } },
      error: null,
    });
    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId,
        visit: 3,
        result: "open",
        stateJson: { selected: { itemId: itemB } },
      }),
    ).toMatchObject({
      screenRun: {
        id: screenRunId,
        page: {
          visit: 4,
          stepKey: "item",
          stateJson: { steps: { board: { values: { itemId: itemB } } } },
        },
      },
      error: null,
    });
    expect(await counts(orm)).toEqual(before);
  },
);

exampleTest("returns InvalidInputError for a selection that is not an item id", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const screenRunId = await openItems(browser);

  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 1,
      result: "open",
      stateJson: { selected: { itemId: 42 } },
    }),
  ).toMatchObject({
    screenRun: null,
    endedScreenRunId: null,
    error: { __typename: "InvalidInputError" },
  });
});

exampleTest("keeps Ana's visit open when Sam gives her run a result", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const screenRunId = await openItems(ana.browser);
  const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

  expect(await submitScreenRunResult(sam.browser, input)).toEqual({
    screenRun: null,
    endedScreenRunId: null,
    error: notFound(),
  });
  expect(await submitScreenRunResult(ana.browser, input)).toMatchObject({
    screenRun: { page: { visit: 2, stepKey: "item" } },
    error: null,
  });
});

exampleTest("two concurrent submissions open exactly one new visit", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const screenRunId = await openItems(browser);
  const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

  const results = await Promise.all([
    submitScreenRunResult(browser, input),
    submitScreenRunResult(browser, input),
  ]);

  expect(results.find(({ error }) => error === null)).toMatchObject({
    screenRun: { id: screenRunId, page: { visit: 2, stepKey: "item" } },
    endedScreenRunId: null,
  });
  expect(results.find(({ error }) => error !== null)).toMatchObject({
    screenRun: null,
    endedScreenRunId: null,
    error: { __typename: "ConflictError" },
  });
});

exampleTest("returns NotFoundError for a result on a closed run", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const screenRunId = await openItems(browser);
  expect(await closeScreenRun(browser, screenRunId)).toEqual({
    closedScreenRunId: screenRunId,
    error: null,
  });

  expect(
    await submitScreenRunResult(browser, { screenRunId, visit: 1, result: "open", stateJson: {} }),
  ).toEqual({
    screenRun: null,
    endedScreenRunId: null,
    error: notFound(),
  });
});

test("submits a month from a screen run", async () => {
  let actionMonth: string | null = null;
  const env = await TestEnv.start({
    modules: [
      screenMonthExample((month) => {
        actionMonth = month;
      }),
    ],
  });
  onTestFinished(() => env.stop());
  const { browser } = await env.signInAsOwner();
  const { screenRun, error } = await startScreenRun(browser, { processKey: "report-month" });
  expect(error).toBeNull();

  const invalid = await submitScreenRunResult(browser, {
    screenRunId: screenRun!.id,
    visit: 1,
    result: "save",
    stateJson: { report: { month: "2026-12", comparisonMonth: "2026-13" } },
  });
  const result = await submitScreenRunResult(browser, {
    screenRunId: screenRun!.id,
    visit: 1,
    result: "save",
    stateJson: { report: { month: "2026-12", comparisonMonth: "" } },
  });

  expect(invalid.error).toMatchObject({ __typename: "InvalidInputError" });
  expect(result.error).toBeNull();
  expect(actionMonth).toBe("2026-12");
});

function screenMonthExample(report: (month: string) => void) {
  return {
    migrations: exampleMigrations,
    definition: {
      ...exampleModule,
      create: (dependencies: Parameters<typeof exampleModule.create>[0]) => {
        const example = exampleModule.create(dependencies);
        const save = example.pageActions["acme.example.saveItem"].params;
        const params = save.extend({ month: save.shape.reference }).pick({ month: true });
        const action: ProcessActionRegistration<{ month: string }> = {
          params,
          run: (_ctx, _tx, { params: { month } }) => {
            report(month);
            return Promise.resolve();
          },
        };
        return {
          ...example,
          processes: [...example.processes, monthProcess],
          pages: [...example.pages, monthPage],
          processActions: { ...example.processActions, "acme.example.reportMonth": action },
        };
      },
    },
  };
}

const monthProcess: ManualProcessDeclaration = {
  key: "report-month",
  trigger: { kind: "manual", visibility: ["in_app"] },
  steps: [
    {
      kind: "page",
      key: "report",
      page: "month",
      results: ["save"],
      values: { month: "/report/month" },
    },
    {
      kind: "action",
      key: "save",
      after: [{ step: "report", when: { result: "save" } }],
      action: {
        name: "acme.example.reportMonth",
        params: { month: { $step: "report.values.month" } },
      },
    },
  ],
};

const monthPage: PageDeclaration = {
  id: "month",
  title: "Report",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Report" }, children: ["form", "save"] },
      form: {
        type: "InputForm",
        props: {
          state: { $bindState: "/report" },
          inputs: [
            { name: "month", label: "Month", kind: "month", required: true },
            { name: "comparisonMonth", label: "Comparison month", kind: "month" },
          ],
        },
      },
      save: {
        type: "Button",
        props: { label: "Save", variant: "primary" },
        on: { press: { action: "result", params: { code: "save" } } },
      },
    },
  },
};
