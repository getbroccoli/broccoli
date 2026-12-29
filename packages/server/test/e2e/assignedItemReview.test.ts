// @module-tag slow
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { sql } from "@getbroccoli/sdk/db";
import { seedItem } from "@getbroccoli/module-example/testing";
import {
  answer,
  type Browser,
  databaseFor,
  expect,
  exampleTest,
  notificationJobs,
  openItems,
  readItem,
  readRun,
  reassign,
  reviewForSam,
  reviewTask,
  signInEmployee,
  sseMessages,
  taskPage,
  taskStatus,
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
          task: { id: taskId, status: "TO_DO" },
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
  "reporting a problem finishes the review with the item still planned and emails the coordinator",
  async ({ env }) => {
    const { orm, sam, cory, itemId, taskId, runId, owner } = await reviewForSam(env);
    expect(await answer(sam.browser, taskId, "problem")).toMatchObject({
      task: { status: "DONE" },
      error: null,
    });
    expect(await (await owner.browser.graphql(readRun, { id: runId })).json()).toMatchObject({
      data: {
        manualProcessRun: {
          status: "FINISHED",
          visits: [
            { visit: 1, stepKey: "review", result: "problem" },
            { visit: 2, stepKey: "email_coordinator", result: null },
          ],
        },
      },
    });
    expect(await readItem(sam.browser, itemId)).toMatchObject({
      data: { recordsByIds: [{ valuesJson: { status: "planned" } }] },
    });
    expect(await notificationJobs(orm, runId)).toEqual([
      {
        key: `${runId}:email_coordinator`,
        emailTemplateKey: "acme.example.item_problem",
        recipient: { employeeId: cory },
        record: { recordType: "acme.example.Item", recordId: itemId },
      },
    ]);
  },
);

exampleTest("finishing the review emails nobody", async ({ env }) => {
  const { orm, sam, taskId, runId } = await reviewForSam(env);
  expect(await answer(sam.browser, taskId, "finished")).toMatchObject({ error: null });
  expect(await notificationJobs(orm, runId)).toEqual([]);
});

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

type ChangedRecord = { type: string; id?: string; operation?: string };

exampleTest(
  "answering a page task tells its assignee's tabs the task changed, and nobody else",
  async ({ env }) => {
    const { sam, taskId } = await reviewForSam(env);
    const otherTab = await openTab(sam.browser, "sam-2");
    const carl = await signInEmployee(env, "Carl");
    const colleague = await openTab(carl.browser, "carl");
    try {
      await answer(sam.browser, taskId, "finished");

      expect(await changedRecords(otherTab, 2_000)).toContainEqual({
        type: "task",
        id: taskId,
        operation: "UPDATED",
      });
      expect(await changedRecords(colleague, 2_000)).not.toContainEqual(
        expect.objectContaining({ type: "task", id: taskId }),
      );
    } finally {
      await Promise.all([otherTab.cancel(), colleague.cancel()]);
    }
  },
);

/** Opens the live stream of one browser tab. */
async function openTab(browser: Browser, tab: string) {
  const response = await browser.get(`/api/live?tab=${tab}`);
  expect(response.status).toBe(200);
  return sseMessages(response);
}

/** Every record the tab is told changed until its stream goes quiet. */
async function changedRecords(
  stream: ReturnType<typeof sseMessages>,
  timeoutMs: number,
): Promise<ChangedRecord[]> {
  const records: ChangedRecord[] = [];
  for (
    let message = await stream.next(timeoutMs);
    message;
    message = await stream.next(timeoutMs)
  ) {
    records.push(...(JSON.parse(message) as { records: ChangedRecord[] }).records);
  }
  return records;
}
