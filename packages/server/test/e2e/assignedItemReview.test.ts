import { todayInLondon } from "@broccoli/sdk/dates";
import { sql } from "@broccoli/sdk/db";
import { seedItem } from "@broccoli/module-example/testing";
import {
  type Browser,
  databaseFor,
  expect,
  exampleTest,
  openItems,
  signInEmployee,
  submitScreenRunResult,
  type TestEnv,
} from "#test/support";

exampleTest(
  "Sam finishes the review and the item records Sam and the action visit",
  async ({ env }) => {
    const { sam, itemId, taskId, runId, owner } = await reviewForSam(env);
    const response = await sam.browser.graphql(taskPage, { taskId });
    type ReviewPageSpec = { root: string; elements: Record<string, { children?: string[] }> };
    const body = (await response.json()) as {
      data: { taskPage: { page: { specJson: ReviewPageSpec } } };
    };
    expect(body).toMatchObject({
      data: {
        taskPage: {
          taskId,
          process: { id: "acme.example/review-item", layout: "FULL_SCREEN" },
          page: {
            visit: 1,
            stepKey: "review",
            title: "Review item",
            stateJson: { run: { subject: itemId }, me: sam.id },
          },
        },
      },
    });
    const { elements, root } = body.data.taskPage.page.specJson;
    const children = elements[root]?.children?.map((id) => elements[id]);
    for (const [label, code] of [
      ["Finished", "finished"],
      ["Problem", "problem"],
    ]) {
      expect(children).toContainEqual(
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
            { visit: 1, stepKey: "review", result: "finished" },
            { visit: 2, stepKey: "finish", result: null },
          ],
        },
      },
    });
    expect(await readItem(sam.browser, itemId)).toMatchObject({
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

exampleTest(
  "reporting a problem finishes the review with the item still planned",
  async ({ env }) => {
    const { sam, itemId, taskId, runId, owner } = await reviewForSam(env);
    expect(await answer(sam.browser, taskId, "problem")).toMatchObject({
      task: { status: "DONE" },
      error: null,
    });
    expect(await (await owner.browser.graphql(readRun, { id: runId })).json()).toMatchObject({
      data: {
        manualProcessRun: {
          status: "FINISHED",
          visits: [{ visit: 1, stepKey: "review", result: "problem" }],
        },
      },
    });
    expect(await readItem(sam.browser, itemId)).toMatchObject({
      data: { recordsByIds: [{ valuesJson: { status: "planned" } }] },
    });
  },
);

exampleTest("another employee cannot open or answer Sam's review", async ({ env }) => {
  const { sam, taskId } = await reviewForSam(env);
  const ben = await signInEmployee(env, "Ben");
  expect(await (await ben.browser.graphql(taskPage, { taskId })).json()).toEqual({
    data: { taskPage: null },
  });
  expect(await answer(ben.browser, taskId, "finished")).toEqual({
    task: null,
    nextTaskId: null,
    error: { __typename: "NotFoundError", message: "No task has this id." },
  });
  expect(await reviewTask(sam.browser)).toBe(taskId);
});

exampleTest(
  "ordinary Mark done directs Sam to the page and leaves the task to do",
  async ({ env }) => {
    const { sam, taskId } = await reviewForSam(env);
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
    expect(await reviewTask(sam.browser)).toBe(taskId);
  },
);

exampleTest("Sam's second answer to the review is a conflict", async ({ env }) => {
  const { sam, taskId } = await reviewForSam(env);
  expect(await answer(sam.browser, taskId, "finished")).toMatchObject({ error: null });
  expect(await answer(sam.browser, taskId, "finished")).toEqual({
    task: null,
    nextTaskId: null,
    error: { __typename: "ConflictError", message: "This page has already been answered." },
  });
});

exampleTest(
  "reassigning the item moves the review to Ben and clearing the assignee cancels Ben's task",
  async ({ env }) => {
    const { sam, ana, taskId, itemId } = await reviewForSam(env);
    const ben = await signInEmployee(env, "Ben");
    await reassign(ana.browser, itemId, ben.id);
    expect(await taskStatus(sam.browser, taskId)).toEqual({
      data: { task: { status: "CANCELLED" } },
    });
    const next = await reviewTask(ben.browser);
    expect(next).not.toBe(taskId);
    await reassign(ana.browser, itemId, null);
    expect(await taskStatus(ben.browser, next)).toEqual({
      data: { task: { status: "CANCELLED" } },
    });
  },
);

exampleTest("a change to status alone starts no further review", async ({ env }) => {
  const { orm, sam, itemId, taskId, runId } = await reviewForSam(env);
  expect(await answer(sam.browser, taskId, "finished")).toMatchObject({ error: null });
  expect(await readItem(sam.browser, itemId)).toMatchObject({
    data: { recordsByIds: [{ valuesJson: { status: "done" } }] },
  });
  const runs = await orm.execute(sql`
    select id from process_runs where record_id = ${itemId} and record_type = 'acme.example.Item' and start_cause = 'started_on_event'
  `);
  expect(runs.rows).toEqual([{ id: runId }]);
  const tasks = await orm.execute(
    sql`select id from tasks where type = 'process_page_to_do' and record_id = ${itemId}`,
  );
  expect(tasks.rows).toEqual([{ id: taskId }]);
});

exampleTest(
  "Items returns no next task when the next page opens on the same screen",
  async ({ env }) => {
    await env.seed.owner();
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const itemId = await seedItem(databaseFor(env), {
      reference: "I-1",
      assigneeId: ana.id,
      date: todayInLondon(),
    });
    const screenRunId = await openItems(ana.browser);
    const response = await ana.browser.graphql(
      `mutation($input:ScreenRunResultInput!){
    processes{submitScreenRunResult(input:$input){screenRun{id page{stepKey}} nextTaskId error{__typename}}}
  }`,
      { input: { screenRunId, visit: 1, result: "open", stateJson: { selected: { itemId } } } },
    );
    expect(await response.json()).toEqual({
      data: {
        processes: {
          submitScreenRunResult: {
            screenRun: { id: screenRunId, page: { stepKey: "item" } },
            nextTaskId: null,
            error: null,
          },
        },
      },
    });
  },
);

async function reviewForSam(env: TestEnv) {
  const owner = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const orm = databaseFor(env);
  const itemId = await seedItem(orm, {
    reference: "I-1",
    date: todayInLondon(),
    assigneeId: ana.id,
  });
  await reassign(ana.browser, itemId, sam.id);
  const taskId = await reviewTask(sam.browser);
  const { rows } = await orm.execute<{ run_id: string }>(
    sql`select run_id from process_run_visits where task_id = ${taskId}`,
  );
  expect(rows).toHaveLength(1);
  return { owner, ana, sam, orm, itemId, taskId, runId: rows[0]!.run_id };
}

async function reassign(browser: Browser, itemId: string, assignee: string | null) {
  const screenRunId = await openItems(browser);
  expect(
    await submitScreenRunResult(browser, {
      screenRunId,
      visit: 1,
      result: "open",
      stateJson: { selected: { itemId } },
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
      stateJson: { form: { assignee } },
    }),
  ).toMatchObject({ screenRun: { page: { stepKey: "board" } }, error: null });
}

async function reviewTask(browser: Browser) {
  const response = await browser.graphql(`{ myTasks { needsYou { id type title status } } }`);
  const body = (await response.json()) as {
    data: { myTasks: { needsYou: { id: string; type: string; title: string; status: string }[] } };
  };
  expect(body).not.toHaveProperty("errors");
  const tasks = body.data.myTasks.needsYou.filter((task) => task.type === "PROCESS_PAGE_TO_DO");
  expect(tasks).toMatchObject([{ title: "Review item", status: "TO_DO" }]);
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

async function readItem(browser: Browser, item: string) {
  return (
    await browser.graphql(
      `query($item:ID!){
    recordsByIds(recordType:"acme.example.Item",ids:[$item],fields:["status"]){valuesJson}
    recordHistory(recordType:"acme.example.Item",recordId:$item,first:1){
      edges{node{author{email kind} cause{kind ref} changes{field oldValue newValue}}}
    }
  }`,
      { item },
    )
  ).json();
}
const taskPage = `query($taskId:ID!){taskPage(taskId:$taskId){taskId process{id layout} page{visit stepKey title specJson stateJson}}}`;
const readRun = `query($id:ID!){manualProcessRun(id:$id){id status visits{visit stepKey result}}}`;
