import { seedJob } from "@broccoli/module-fleet/testing";
import { todayInLondon } from "@broccoli/sdk/dates";

import {
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  fleetTest,
  notFound,
  openDispatch,
  signInEmployee,
  startScreenRun,
  submitScreenRunResult,
} from "#test/support";

fleetTest(
  "Ana can pick a job, go back and pick another without storing process progress",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
    const orm = databaseFor(env);
    const date = todayInLondon();
    const jobA = await seedJob(orm, { reference: "J-A", date });
    const jobB = await seedJob(orm, { reference: "J-B", date });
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
        stateJson: { selected: { jobId: jobA } },
      }),
    ).toMatchObject({
      screenRun: {
        id: screenRunId,
        page: {
          visit: 2,
          stepKey: "job",
          title: "Job",
          stateJson: { steps: { board: { values: { jobId: jobA } } } },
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
        stateJson: { selected: { jobId: jobB } },
      }),
    ).toMatchObject({
      screenRun: {
        id: screenRunId,
        page: {
          visit: 4,
          stepKey: "job",
          stateJson: { steps: { board: { values: { jobId: jobB } } } },
        },
      },
      error: null,
    });
    expect(await counts(orm)).toEqual(before);
  },
);

fleetTest("an unoffered result leaves the board open for a valid result", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const screenRunId = await openDispatch(browser);
  const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

  expect(await submitScreenRunResult(browser, { ...input, result: "reassign" })).toMatchObject({
    screenRun: null,
    endedScreenRunId: null,
    error: { __typename: "InvalidInputError" },
  });
  expect(await submitScreenRunResult(browser, input)).toMatchObject({
    screenRun: { page: { visit: 2, stepKey: "job" } },
    error: null,
  });
});

fleetTest("returns InvalidInputError for a selection that is not a job id", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const screenRunId = await openDispatch(browser);

  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 1,
      result: "open",
      stateJson: { selected: { jobId: 42 } },
    }),
  ).toMatchObject({
    screenRun: null,
    endedScreenRunId: null,
    error: { __typename: "InvalidInputError" },
  });
});

fleetTest("keeps Ana's visit open when Sam gives her run a result", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const sam = await signInEmployee(env, "Sam");
  const screenRunId = await openDispatch(ana.browser);
  const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

  expect(await submitScreenRunResult(sam.browser, input)).toEqual({
    screenRun: null,
    endedScreenRunId: null,
    error: notFound(),
  });
  expect(await submitScreenRunResult(ana.browser, input)).toMatchObject({
    screenRun: { page: { visit: 2, stepKey: "job" } },
    error: null,
  });
});

fleetTest(
  "returns ConflictError for a stale visit and still accepts Back on the job",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
    const screenRunId = await openDispatch(browser);
    const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

    expect(await submitScreenRunResult(browser, input)).toMatchObject({
      screenRun: { page: { visit: 2 } },
      error: null,
    });
    expect(await submitScreenRunResult(browser, input)).toMatchObject({
      screenRun: null,
      endedScreenRunId: null,
      error: { __typename: "ConflictError" },
    });
    expect(
      await submitScreenRunResult(browser, { ...input, visit: 2, result: "back" }),
    ).toMatchObject({
      screenRun: { page: { visit: 3, stepKey: "board" } },
      error: null,
    });
  },
);

fleetTest("two concurrent submissions open exactly one new visit", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const screenRunId = await openDispatch(browser);
  const input = { screenRunId, visit: 1, result: "open", stateJson: {} };

  const results = await Promise.all([
    submitScreenRunResult(browser, input),
    submitScreenRunResult(browser, input),
  ]);

  expect(results.find(({ error }) => error === null)).toMatchObject({
    screenRun: { id: screenRunId, page: { visit: 2, stepKey: "job" } },
    endedScreenRunId: null,
  });
  expect(results.find(({ error }) => error !== null)).toMatchObject({
    screenRun: null,
    endedScreenRunId: null,
    error: { __typename: "ConflictError" },
  });
});

fleetTest("returns NotFoundError for a result on a closed run", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const screenRunId = await openDispatch(browser);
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
