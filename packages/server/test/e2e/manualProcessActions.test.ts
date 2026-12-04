import { todayInLondon } from "@broccoli/sdk/dates";
import { sql } from "@broccoli/sdk/db";
import { seedJob } from "@broccoli/module-fleet/testing";
import {
  type Browser,
  closeScreenRun,
  counts,
  databaseFor,
  expect,
  expectBlockedBy,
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
    expect(await readJob(ana.browser, jobId)).toEqual({
      data: {
        recordsByIds: [{ access: { canUpdate: true }, valuesJson: { driver: sam.id } }],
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

fleetTest("Ana can clear a driver only after the reassignment form has loaded", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const orm = databaseFor(env);
  const jobId = await seedJob(orm, { reference: "J-1", date: todayInLondon(), driverId: ana.id });
  const screenRunId = await openReassignment(ana.browser, jobId);
  const save = { screenRunId, visit: 3, result: "save" };
  const before = await counts(orm);

  const response = await ana.browser.graphql(
    `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        screenRun { id }
        error { __typename ... on InvalidInputError { message fields { field code } } }
      } }
    }`,
    { input: { ...save, stateJson: {} } },
  );
  expect(await response.json()).toEqual({
    data: {
      processes: {
        submitScreenRunResult: {
          screenRun: null,
          error: {
            __typename: "InvalidInputError",
            message: "The form has not loaded: try again once it shows.",
            fields: [{ field: "stateJson", code: "missing_value" }],
          },
        },
      },
    },
  });
  expect(await counts(orm)).toEqual(before);
  expect(await readJob(ana.browser, jobId)).toEqual({
    data: {
      recordsByIds: [{ access: { canUpdate: true }, valuesJson: { driver: ana.id } }],
      recordHistory: { edges: [] },
    },
  });

  expect(
    await submitScreenRunResult(ana.browser, { ...save, stateJson: { form: { driver: null } } }),
  ).toMatchObject({
    screenRun: { id: screenRunId, page: { visit: 5, stepKey: "board" } },
    error: null,
  });
  expect(await readJob(ana.browser, jobId)).toMatchObject({
    data: {
      recordsByIds: [{ valuesJson: { driver: null } }],
      recordHistory: {
        edges: [{ node: { changes: [{ field: "driver", oldValue: ana.id, newValue: null }] } }],
      },
    },
  });
});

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
  "refuses Samuel's save on his own job before waiting for employment writes",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Samuel");
    const orm = databaseFor(env);
    const jobId = await seedJob(orm, { reference: "Own", date: todayInLondon(), driverId: sam.id });
    const before = await counts(orm);
    const id = await openReassignment(sam.browser, jobId);
    const save = () =>
      sam.browser.graphql(
        `mutation($input: ScreenRunResultInput!) {
    processes { submitScreenRunResult(input: $input) { screenRun { id } error { __typename } } }
  }`,
        {
          input: {
            screenRunId: id,
            visit: 3,
            result: "save",
            stateJson: { form: { driver: null } },
          },
        },
      );
    let response: Promise<Response>;
    const refusedWhileLocked = await orm.transaction(async (tx) => {
      await tx.execute(sql`lock table employments in share row exclusive mode`);
      const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      response = save();
      return Promise.race([
        response.then(() => true),
        expectBlockedBy(orm, rows[0]!.pid).then(() => false),
      ]);
    });
    expect(await (await response!).json()).toMatchObject({
      errors: [{ message: "You are not allowed to do this.", extensions: { code: "FORBIDDEN" } }],
    });
    expect(refusedWhileLocked).toBe(true);
    expect(await counts(orm)).toEqual(before);
    expect(await readJob(sam.browser, jobId)).toEqual({
      data: {
        recordsByIds: [{ access: { canUpdate: false }, valuesJson: { driver: sam.id } }],
        recordHistory: { edges: [] },
      },
    });
  },
);

fleetTest("allows a screen result client to request UnavailableError", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const id = await openDispatch(browser);
  const response = await browser.graphql(
    `mutation($input: ScreenRunResultInput!) {
      processes { submitScreenRunResult(input: $input) {
        error { __typename ... on UnavailableError { message } }
      } }
    }`,
    { input: { screenRunId: id, visit: 1, result: "not-offered", stateJson: {} } },
  );
  expect(await response.json()).toEqual({
    data: { processes: { submitScreenRunResult: { error: { __typename: "InvalidInputError" } } } },
  });
});

async function readJob(browser: Browser, jobId: string): Promise<unknown> {
  const response = await browser.graphql(
    `query($job: ID!) {
    recordsByIds(recordType: "acme.fleet.Job", ids: [$job], fields: ["driver"]) { access { canUpdate } valuesJson }
    recordHistory(recordType: "acme.fleet.Job", recordId: $job, first: 1) {
      edges { node { operation author { kind email } cause { kind ref } changes { field oldValue newValue } } }
    }
  }`,
    { job: jobId },
  );
  return response.json();
}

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
