import { sql } from "@getbroccoli/sdk/db";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";
import { type Browser, expect, type TestEnv } from "@getbroccoli/api/testing";

import { databaseFor, openItems, submitScreenRunResult } from "./manualProcessBrowser";
import { signInEmployee } from "./timeOffRequestBrowser";

/** Sam's review of an item whose coordinator is Cory, joined, with the run it belongs to. */
export async function reviewForSam(env: TestEnv) {
  const owner = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const coordinator = await env.seed.user({
    email: "cory@example.com",
    permissionProfiles: ["acme.example.COORDINATOR"],
  });
  const cory = await env.seed.employee({ firstName: "Cory", userId: coordinator.id });
  const orm = databaseFor(env);
  const itemId = await seedItem(orm, {
    reference: "I-1",
    date: todayInLondon(),
    assigneeId: ana.id,
    coordinatorId: cory.id,
  });
  await reassign(ana.browser, itemId, sam.id);
  const taskId = await reviewTask(sam.browser);
  const { rows } = await orm.execute<{ run_id: string }>(
    sql`select run_id from process_run_visits where task_id = ${taskId}`,
  );
  expect(rows).toHaveLength(1);
  return { owner, ana, sam, cory: cory.id, orm, itemId, taskId, runId: rows[0]!.run_id };
}

/** The jobs the run queued to send notifications, as stored. */
export async function notificationJobs(orm: ReturnType<typeof databaseFor>, runId: string) {
  const { rows } = await orm.execute<{ data: unknown }>(
    sql`select data from pgboss.job where name = 'notifications.send' and data->>'key' like ${`${runId}:%`}`,
  );
  return rows.map(({ data }) => data);
}

/** Reassigns the item through the Items board. */
export async function reassign(browser: Browser, itemId: string, assignee: string | null) {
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

/** The review task the item's assignee has, by id. */
export async function reviewTask(browser: Browser) {
  const response = await browser.graphql(`{ myTasks { needsYou { id type title status } } }`);
  const body = (await response.json()) as {
    data: { myTasks: { needsYou: { id: string; type: string; title: string; status: string }[] } };
  };
  expect(body).not.toHaveProperty("errors");
  const tasks = body.data.myTasks.needsYou.filter((task) => task.type === "PROCESS_PAGE_TO_DO");
  expect(tasks).toMatchObject([{ title: "Review item", status: "TO_DO" }]);
  return tasks[0]!.id;
}

/** Answers the review's page. */
export async function answer(browser: Browser, taskId: string, result: string) {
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

export async function taskStatus(browser: Browser, id: string) {
  return (await browser.graphql(`query($id:ID!){ task(id:$id){status} }`, { id })).json();
}

export async function readItem(browser: Browser, item: string) {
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

export const taskPage = `query($taskId:ID!){taskPage(taskId:$taskId){task{id status} process{id layout} page{visit stepKey title specJson stateJson}}}`;
export const readRun = `query($id:ID!){manualProcessRun(id:$id){id status visits{visit stepKey result}}}`;
