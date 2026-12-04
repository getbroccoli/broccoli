import { todayInLondon } from "@broccoli/sdk/dates";
import { seedJob } from "@broccoli/module-fleet/testing";
import {
  type Browser,
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  fleetTest,
  openDispatch,
  signInEmployee,
  submitScreenRunResult,
} from "#test/support";

fleetTest(
  "Ana reassigns a job and the run names every visit back to the board",
  async ({ env }) => {
    const owner = await env.signInAsOwner();
    const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
    const sam = await signInEmployee(env, "Samuel");
    const jobId = await seedJob(databaseFor(env), {
      reference: "J-1",
      date: todayInLondon(),
      driverId: ana.id,
    });

    const id = await openReassignment(ana.browser, jobId);
    expect(
      await submitScreenRunResult(ana.browser, {
        screenRunId: id,
        visit: 3,
        result: "save",
        stateJson: { form: { driver: sam.id } },
      }),
    ).toMatchObject({
      screenRun: { id, page: { visit: 5, stepKey: "board" } },
      error: null,
    });
    const result = await ana.browser.graphql(
      `query($job: ID!) {
    recordsByIds(recordType: "acme.fleet.Job", ids: [$job], fields: ["driver"]) { valuesJson }
    recordHistory(recordType: "acme.fleet.Job", recordId: $job, first: 1) {
      edges { node { operation author { kind email } cause { kind ref } changes { field oldValue newValue } } }
    }
  }`,
      { job: jobId },
    );
    expect(await result.json()).toEqual({
      data: {
        recordsByIds: [{ valuesJson: { driver: sam.id } }],
        recordHistory: {
          edges: [
            {
              node: {
                operation: "UPDATED",
                author: { kind: "SIGNED_IN_USER", email: "ana@example.com" },
                cause: { kind: "PROCESS_RUN_STEP", ref: `${id}/4` },
                changes: [{ field: "driver", oldValue: ana.id, newValue: sam.id }],
              },
            },
          ],
        },
      },
    });
    const stored = {
      data: {
        manualProcessRun: {
          id,
          process: { id: "acme.fleet/dispatch" },
          status: "IN_PROGRESS",
          visits: [
            { visit: 1, stepKey: "board", result: "open", valuesJson: { jobId } },
            { visit: 2, stepKey: "job", result: "reassign", valuesJson: {} },
            { visit: 3, stepKey: "reassign", result: "save", valuesJson: { driver: sam.id } },
            { visit: 4, stepKey: "save", result: null, valuesJson: {} },
            { visit: 5, stepKey: "board", result: null, valuesJson: {} },
          ],
        },
      },
    };
    expect(await (await ana.browser.graphql(readRun, { id })).json()).toEqual(stored);
    expect(await (await owner.browser.graphql(readRun, { id })).json()).toEqual(stored);
    expect(await (await sam.browser.graphql(readRun, { id })).json()).toEqual({
      data: { manualProcessRun: null },
    });
  },
);

fleetTest("browsing the reassignment form and backing out stores nothing", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const orm = databaseFor(env);
  const jobId = await seedJob(orm, { reference: "Browse", date: todayInLondon() });
  const before = await counts(orm);
  const id = await openReassignment(ana.browser, jobId);
  expect(
    await submitScreenRunResult(ana.browser, {
      screenRunId: id,
      visit: 3,
      result: "back",
      stateJson: { form: { driver: ana.id } },
    }),
  ).toMatchObject({ screenRun: { page: { visit: 4, stepKey: "job" } }, error: null });
  expect(await closeScreenRun(ana.browser, id)).toMatchObject({
    closedScreenRunId: id,
    error: null,
  });
  expect(await counts(orm)).toEqual(before);
});

fleetTest(
  "refuses Samuel's save on his own job without storing the run or a change",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Samuel");
    const orm = databaseFor(env);
    const jobId = await seedJob(orm, { reference: "Own", date: todayInLondon(), driverId: sam.id });
    const before = await counts(orm);
    const id = await openReassignment(sam.browser, jobId);
    const response = await sam.browser.graphql(
      `mutation($input: ScreenRunResultInput!) {
    processes { submitScreenRunResult(input: $input) { screenRun { id } error { __typename } } }
  }`,
      {
        input: { screenRunId: id, visit: 3, result: "save", stateJson: { form: { driver: null } } },
      },
    );
    expect(await response.json()).toMatchObject({
      errors: [{ message: "You may not change this job.", extensions: { code: "FORBIDDEN" } }],
    });
    expect(await counts(orm)).toEqual(before);
    const job = await sam.browser.graphql(
      `query($id: ID!) { recordsByIds(recordType: "acme.fleet.Job", ids: [$id], fields: ["driver"]) { valuesJson } }`,
      { id: jobId },
    );
    expect(await job.json()).toEqual({
      data: { recordsByIds: [{ valuesJson: { driver: sam.id } }] },
    });
  },
);

async function openReassignment(browser: Browser, jobId: string) {
  const id = await openDispatch(browser);
  expect(
    await submitScreenRunResult(browser, {
      screenRunId: id,
      visit: 1,
      result: "open",
      stateJson: { selected: { jobId } },
    }),
  ).toMatchObject({ screenRun: { page: { visit: 2, stepKey: "job" } }, error: null });
  expect(
    await submitScreenRunResult(browser, {
      screenRunId: id,
      visit: 2,
      result: "reassign",
      stateJson: {},
    }),
  ).toMatchObject({ screenRun: { page: { visit: 3, stepKey: "reassign" } }, error: null });
  return id;
}

const readRun = `query($id: ID!) {
  manualProcessRun(id: $id) { id process { id } status visits { visit stepKey result valuesJson } }
}`;
