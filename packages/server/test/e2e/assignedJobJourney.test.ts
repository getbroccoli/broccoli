import { todayInLondon } from "@broccoli/sdk/dates";
import { sql } from "@broccoli/sdk/db";
import { seedJob } from "@broccoli/module-fleet/testing";
import {
  type Browser,
  databaseFor,
  expect,
  fleetTest,
  openDispatch,
  signInEmployee,
  submitScreenRunResult,
  type TestEnv,
} from "#test/support";

fleetTest(
  "Sam finishes the journey and the job records Sam and the action visit",
  async ({ env }) => {
    const { sam, jobId, taskId, runId, owner } = await journeyForSam(env);
    const response = await sam.browser.graphql(taskPage, { taskId });
    const body = (await response.json()) as {
      data: { taskPage: { page: { specJson: { elements: Record<string, unknown> } } } };
    };
    expect(body).toMatchObject({
      data: {
        taskPage: {
          taskId,
          process: { id: "acme.fleet/job-journey", layout: "FULL_SCREEN" },
          page: {
            visit: 1,
            stepKey: "journey",
            title: "Journey",
            stateJson: { run: { subject: jobId }, me: sam.id },
          },
        },
      },
    });
    const elements = Object.values(body.data.taskPage.page.specJson.elements);
    for (const [label, code] of [
      ["Finished", "finished"],
      ["Problem", "problem"],
    ]) {
      expect(elements).toContainEqual(
        expect.objectContaining({
          type: "Button",
          props: expect.objectContaining({ label }) as unknown,
          on: expect.objectContaining({
            press: expect.objectContaining({ action: "result", params: { code } }) as unknown,
          }) as unknown,
        }),
      );
    }

    expect(await answer(sam.browser, taskId, "finished")).toMatchObject({
      task: { id: taskId, status: "DONE" },
      nextTaskId: null,
      error: null,
    });
    expect(await (await owner.browser.graphql(readRun, { id: runId })).json()).toEqual({
      data: {
        manualProcessRun: {
          id: runId,
          status: "FINISHED",
          visits: [
            { visit: 1, stepKey: "journey", result: "finished" },
            { visit: 2, stepKey: "finish", result: null },
          ],
        },
      },
    });
    expect(await readJob(sam.browser, jobId)).toMatchObject({
      data: {
        recordsByIds: [{ valuesJson: { status: "done" } }],
        recordHistory: {
          edges: [
            {
              node: {
                author: { email: "sam@example.com", kind: "SIGNED_IN_USER" },
                cause: { kind: "PROCESS_RUN_STEP", ref: `${runId}/2` },
                changes: [{ field: "status", oldValue: "planned", newValue: "done" }],
              },
            },
          ],
        },
      },
    });
  },
);

fleetTest(
  "reporting a problem finishes the journey with the job still planned",
  async ({ env }) => {
    const { sam, jobId, taskId, runId, owner } = await journeyForSam(env);
    expect(await answer(sam.browser, taskId, "problem")).toMatchObject({
      task: { status: "DONE" },
      error: null,
    });
    expect(await (await owner.browser.graphql(readRun, { id: runId })).json()).toMatchObject({
      data: {
        manualProcessRun: {
          status: "FINISHED",
          visits: [{ visit: 1, stepKey: "journey", result: "problem" }],
        },
      },
    });
    expect(await readJob(sam.browser, jobId)).toMatchObject({
      data: { recordsByIds: [{ valuesJson: { status: "planned" } }] },
    });
  },
);

fleetTest("another employee cannot open or answer Sam's journey", async ({ env }) => {
  const { sam, taskId } = await journeyForSam(env);
  const ben = await signInEmployee(env, "Ben");
  expect(await (await ben.browser.graphql(taskPage, { taskId })).json()).toEqual({
    data: { taskPage: null },
  });
  expect(await answer(ben.browser, taskId, "finished")).toEqual({
    task: null,
    nextTaskId: null,
    error: { __typename: "NotFoundError", message: "No task has this id." },
  });
  expect(await journeyTask(sam.browser)).toBe(taskId);
});

fleetTest(
  "ordinary Mark done directs Sam to the page and leaves the task to do",
  async ({ env }) => {
    const { sam, taskId } = await journeyForSam(env);
    const response = await sam.browser.graphql(
      `mutation($id: ID!) { tasks { markDone(input: {id: $id}) { task { id } error { __typename ... on Error {message} } } } }`,
      { id: taskId },
    );
    expect(await response.json()).toEqual({
      data: {
        tasks: {
          markDone: {
            task: null,
            error: { __typename: "ConflictError", message: "Open this task's page to finish it." },
          },
        },
      },
    });
    expect(await journeyTask(sam.browser)).toBe(taskId);
  },
);

fleetTest("Sam's second answer to the journey is a conflict", async ({ env }) => {
  const { sam, taskId } = await journeyForSam(env);
  expect(await answer(sam.browser, taskId, "finished")).toMatchObject({ error: null });
  expect(await answer(sam.browser, taskId, "finished")).toEqual({
    task: null,
    nextTaskId: null,
    error: { __typename: "ConflictError", message: "This page has already been answered." },
  });
});

fleetTest(
  "reassigning the job moves the journey to Ben and clearing the driver cancels Ben's task",
  async ({ env }) => {
    const { sam, ana, taskId, jobId } = await journeyForSam(env);
    const ben = await signInEmployee(env, "Ben");
    await reassign(ana.browser, jobId, ben.id);
    expect(await taskStatus(sam.browser, taskId)).toEqual({
      data: { task: { status: "CANCELLED" } },
    });
    const next = await journeyTask(ben.browser);
    expect(next).not.toBe(taskId);
    await reassign(ana.browser, jobId, null);
    expect(await taskStatus(ben.browser, next)).toEqual({
      data: { task: { status: "CANCELLED" } },
    });
  },
);

fleetTest("a change to status alone starts no further journey", async ({ env }) => {
  const { orm, sam, jobId, taskId, runId } = await journeyForSam(env);
  expect(await answer(sam.browser, taskId, "finished")).toMatchObject({ error: null });
  expect(
    (
      await orm.execute(sql`
    select id from process_runs where record_id = ${jobId} and record_type = 'acme.fleet.Job' and start_cause = 'started_on_event'
  `)
    ).rows,
  ).toEqual([{ id: runId }]);
  expect(
    (
      await orm.execute(
        sql`select id from tasks where type = 'process_page_to_do' and record_id = ${jobId}`,
      )
    ).rows,
  ).toEqual([{ id: taskId }]);
});

fleetTest(
  "Dispatch returns no next task when the next page opens on the same screen",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
    const jobId = await seedJob(databaseFor(env), {
      reference: "J-1",
      driverId: ana.id,
      date: todayInLondon(),
    });
    const screenRunId = await openDispatch(ana.browser);
    const response = await ana.browser.graphql(
      `mutation($input:ScreenRunResultInput!){
    processes{submitScreenRunResult(input:$input){screenRun{id page{stepKey}} nextTaskId error{__typename}}}
  }`,
      { input: { screenRunId, visit: 1, result: "open", stateJson: { selected: { jobId } } } },
    );
    expect(await response.json()).toEqual({
      data: {
        processes: {
          submitScreenRunResult: {
            screenRun: { id: screenRunId, page: { stepKey: "job" } },
            nextTaskId: null,
            error: null,
          },
        },
      },
    });
  },
);

async function journeyForSam(env: TestEnv) {
  const owner = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["acme.fleet.DISPATCHER"]);
  const sam = await signInEmployee(env, "Sam");
  const orm = databaseFor(env);
  const jobId = await seedJob(orm, { reference: "J-1", date: todayInLondon(), driverId: ana.id });
  await reassign(ana.browser, jobId, sam.id);
  const taskId = await journeyTask(sam.browser);
  const { rows } = await orm.execute<{ run_id: string }>(
    sql`select run_id from process_run_visits where task_id = ${taskId}`,
  );
  expect(rows).toHaveLength(1);
  return { owner, ana, sam, orm, jobId, taskId, runId: rows[0]!.run_id };
}

async function reassign(browser: Browser, jobId: string, driver: string | null) {
  const screenRunId = await openDispatch(browser);
  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 1,
      result: "open",
      stateJson: { selected: { jobId } },
    }),
  ).toMatchObject({ error: null });
  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 2,
      result: "reassign",
      stateJson: {},
    }),
  ).toMatchObject({ error: null });
  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 3,
      result: "save",
      stateJson: { form: { driver } },
    }),
  ).toMatchObject({ screenRun: { page: { stepKey: "board" } }, error: null });
}

async function journeyTask(browser: Browser) {
  const response = await browser.graphql(`{ myTasks { needsYou { id type title status } } }`);
  const body = (await response.json()) as {
    data: { myTasks: { needsYou: { id: string; type: string; title: string; status: string }[] } };
  };
  expect(body).not.toHaveProperty("errors");
  const tasks = body.data.myTasks.needsYou.filter((task) => task.type === "PROCESS_PAGE_TO_DO");
  expect(tasks).toMatchObject([{ title: "Journey", status: "TO_DO" }]);
  return tasks[0]!.id;
}

async function answer(browser: Browser, taskId: string, result: string) {
  const response = await browser.graphql(
    `mutation($input:TaskPageResultInput!) {
    processes { submitTaskPageResult(input:$input) { task {id status} nextTaskId error { __typename ... on Error {message} } } }
  }`,
    { input: { taskId, visit: 1, result, stateJson: {} } },
  );
  const body = (await response.json()) as {
    data: { processes: { submitTaskPageResult: unknown } };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.processes.submitTaskPageResult;
}

async function taskStatus(browser: Browser, id: string) {
  return (await browser.graphql(`query($id:ID!){ task(id:$id){status} }`, { id })).json();
}

async function readJob(browser: Browser, job: string) {
  return (
    await browser.graphql(
      `query($job:ID!){
    recordsByIds(recordType:"acme.fleet.Job",ids:[$job],fields:["status"]){valuesJson}
    recordHistory(recordType:"acme.fleet.Job",recordId:$job,first:1){
      edges{node{author{email kind} cause{kind ref} changes{field oldValue newValue}}}
    }
  }`,
      { job },
    )
  ).json();
}
const taskPage = `query($taskId:ID!){taskPage(taskId:$taskId){taskId process{id layout} page{visit stepKey title specJson stateJson}}}`;
const readRun = `query($id:ID!){manualProcessRun(id:$id){id status visits{visit stepKey result}}}`;
