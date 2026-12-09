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
