// @module-tag slow
import { onTestFinished } from "vitest";
import { itemRecordType } from "@getbroccoli/module-example";
import { seedItem } from "@getbroccoli/module-example/testing";

import {
  ADMIN,
  approvalRequest,
  approvalService,
  approvalToday,
  approveReviewedImport,
  calendarDate,
  connectDatabase,
  createBrowser,
  createJobRunner,
  createLogger,
  databaseFor,
  expect,
  MANAGED_ASSIGNMENT,
  notificationFlow,
  signedIn,
  signInAsManagedOwner,
  startFakeMailRelay,
  startManagedEnv,
  taskService,
  test,
  TEST_OWNER,
  type TestEnv,
  transactWithApprovals,
} from "#test/support";
// eslint-disable-next-line broccoliImports/import-rules -- Share the approval page fixture with the approvals test.
import { approvalExample } from "../support/example";

test("a manager and starter receive distinct task emails and the manager can open their task", async () => {
  const relay = await startFakeMailRelay();
  onTestFinished(() => relay.stop());
  const { env, accounts } = await startManagedEnv({ mailRelayUrl: relay.url });
  const owner = await signInAsManagedOwner(env, accounts);
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  const credentials = { email: "manager@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  const manager = await env.seed.employee({ userId: user.id, email: credentials.email });
  const starterUser = await env.seed.user({ email: "ada@example.com" });
  const starter = await env.seed.employee({
    firstName: "Ada",
    userId: starterUser.id,
    email: starterUser.email,
  });
  await env.seed.manager(starter.id, manager.id);
  const logger = createLogger("silent");
  const db = connectDatabase(env.db.url, logger);
  onTestFinished(() => db.close());
  const jobs = createJobRunner(env.db.url, logger);
  onTestFinished(() => jobs.stop());
  await jobs.start([]);
  const flow = notificationFlow(db.orm, {
    today: () => calendarDate("2026-11-12"),
    jobs: jobs.queue,
  });
  await flow.processes.turnOn(ADMIN, "notifications.task_created");
  relay.answerNext(200, "<html>ok</html>");

  // Processes have no HTTP start operation yet; the running server consumes these real jobs.
  const started = await flow.processes.startRun(ADMIN, {
    processKey: "welcome_new_starter",
    recordId: starter.id,
  });

  await expect.poll(() => relay.emails.length, { timeout: 20_000 }).toBe(3);
  const first = relay.emails[0]!.body;
  const attempts = relay.emails.filter(({ body }) => body.to === first.to);
  expect(attempts.map(({ body }) => body.idempotencyKey)).toEqual([
    first.idempotencyKey,
    first.idempotencyKey,
  ]);
  const managerEmail = relay.emails.find(({ body }) => body.to === manager.email)!.body;
  const starterEmail = relay.emails.find(({ body }) => body.to === starter.email)!.body;
  expect(managerEmail.idempotencyKey).not.toBe(starterEmail.idempotencyKey);
  const step = started.steps.find((step) => step.task?.assigneeEmployeeId === manager.id)!;
  const task = step.task!;
  expect(managerEmail.blocks).toContainEqual(
    expect.objectContaining({
      type: "button",
      label: "Open task",
      link: `${MANAGED_ASSIGNMENT.publicOrigin}/tasks/${task.id}`,
    }),
  );
  const browser = createBrowser(env.url, MANAGED_ASSIGNMENT.publicOrigin);
  expect((await browser.post("/api/auth/sign-in/email", credentials)).status).toBe(200);
  const response = await browser.graphql("query Task($id: ID!) { task(id: $id) { id title } }", {
    id: task.id,
  });
  expect(await response.json()).toEqual({ data: { task: { id: task.id, title: step.title } } });
});

test.for([
  {
    summary: "Partly approved: 2 of 3",
    train: { position: 1, code: "approved" },
    dinner: { position: 3, code: "approved" },
  },
  {
    summary: "Rejected: 3 of 3",
    train: { position: 1, code: "rejected", comment: "Wrong date" },
    dinner: { position: 3, code: "rejected", comment: "Over budget" },
  },
])(
  "the requester's email says $summary and shows the readable rejection",
  async ({ summary, train, dinner }) => {
    const { relay, megan, rachel, taskId } = await expenseApprovalWithMail();

    const decision = await rachel.browser.graphql(
      `mutation($id: ID!, $items: [TaskItemResultInput!]!) {
        tasks { markDone(input: { id: $id, result: { items: $items } }) { error { __typename } } }
      }`,
      {
        id: taskId,
        items: [train, { position: 2, code: "rejected", comment: "No receipt" }, dinner],
      },
    );

    expect(await decision.json()).toEqual({ data: { tasks: { markDone: { error: null } } } });
    await expect
      .poll(() => relay.emails.filter(({ body }) => body.to === megan.email).length, {
        timeout: 20_000,
      })
      .toBe(1);
    const email = JSON.stringify(relay.emails.find(({ body }) => body.to === megan.email)!.body);
    expect(email).toContain(summary);
    expect(email).toContain("Hotel: No receipt");
    expect(email).not.toContain("Dinner");
    expect(email).not.toContain("Over budget");
  },
);

test("the requester's email includes a long rejection reason and every readable rejection", async () => {
  const { relay, megan, rachel, taskId } = await expenseApprovalWithMail();
  const longReasonTail = " DISTINCTIVE-LONG-REASON-TAIL-7Q4Z.";
  const longReason =
    (
      "The train was booked for the wrong date and needs a new quote. " +
      "Additional detail from the approver. ".repeat(30)
    ).slice(0, 1200 - longReasonTail.length) + longReasonTail;
  expect(longReason).toHaveLength(1200);

  const decision = await rachel.browser.graphql(
    `mutation($id: ID!, $items: [TaskItemResultInput!]!) {
      tasks { markDone(input: { id: $id, result: { items: $items } }) { error { __typename } } }
    }`,
    {
      id: taskId,
      items: [
        { position: 1, code: "rejected", comment: longReason },
        { position: 2, code: "rejected", comment: "No receipt" },
        { position: 3, code: "approved" },
      ],
    },
  );

  expect(await decision.json()).toEqual({ data: { tasks: { markDone: { error: null } } } });
  await expect
    .poll(() => relay.emails.filter(({ body }) => body.to === megan.email).length, {
      timeout: 20_000,
    })
    .toBe(1);
  const body = relay.emails.find(({ body }) => body.to === megan.email)!.body;
  const email = JSON.stringify(body);
  expect(email).toContain("Partly approved: 1 of 3");
  const paragraphs = paragraphTextOf(body.blocks);
  expect(paragraphs).toContain("The train was booked for the wrong date");
  expect(paragraphs).toContain("DISTINCTIVE-LONG-REASON-TAIL-7Q4Z");
  expect(paragraphs).toContain("Hotel: No receipt");
  expect(email).not.toContain("Dinner");
});

test("the assignee's email says who decided their task for them and why", async () => {
  const { relay, rachel, aisha, taskId } = await expenseApprovalWithMail();

  const decision = await aisha.browser.graphql(
    `mutation($id: ID!) { tasks { approve(input: {
      ids: [$id], comment: "Rachel is on leave.", forAssignee: true
    }) { failed { message } error { __typename } } } }`,
    { id: taskId },
  );

  expect(await decision.json()).toEqual({
    data: { tasks: { approve: { failed: [], error: null } } },
  });
  await expect
    .poll(() => relay.emails.filter(({ body }) => body.to === rachel.email).length, {
      timeout: 20_000,
    })
    .toBe(1);
  const email = JSON.stringify(relay.emails.find(({ body }) => body.to === rachel.email)!.body);
  expect(email).toContain("Aisha");
  expect(email).toContain("Approved");
  expect(email).toContain("Rachel is on leave.");
});

test("the assignee's email names the partly approved outcome and keeps a long comment", async () => {
  const { relay, rachel, aisha, taskId } = await expenseApprovalWithMail();
  const commentTail = " DISTINCTIVE-DELEGATED-COMMENT-TAIL-9K2M.";
  const comment =
    (
      "Rachel is on leave. " +
      "The receipts and dates were checked before this decision. ".repeat(20)
    ).slice(0, 1200 - commentTail.length) + commentTail;
  expect(comment).toHaveLength(1200);

  const decision = await aisha.browser.graphql(
    `mutation($id: ID!, $comment: String!, $items: [TaskItemResultInput!]!) {
      tasks { markDone(input: {
        id: $id
        result: { comment: $comment, items: $items }
        forAssignee: true
      }) { error { __typename } } }
    }`,
    {
      id: taskId,
      comment,
      items: [
        { position: 1, code: "approved" },
        { position: 2, code: "rejected", comment: "No receipt" },
        { position: 3, code: "approved" },
      ],
    },
  );

  expect(await decision.json()).toEqual({ data: { tasks: { markDone: { error: null } } } });
  await expect
    .poll(() => relay.emails.filter(({ body }) => body.to === rachel.email).length, {
      timeout: 20_000,
    })
    .toBe(1);
  const body = relay.emails.find(({ body }) => body.to === rachel.email)!.body;
  const text = emailTextOf(body);
  expect(text).toContain("Aisha");
  expect(text).toContain("Partly approved");
  expect(text).toContain("Rachel is on leave.");
  expect(text).toContain("DISTINCTIVE-DELEGATED-COMMENT-TAIL-9K2M");
});

/** Megan asks her manager Rachel to approve three expenses, with task done emails on. */
async function expenseApprovalWithMail() {
  const relay = await startFakeMailRelay();
  onTestFinished(() => relay.stop());
  const { env, accounts } = await startManagedEnv({
    mailRelayUrl: relay.url,
    modules: [approvalExample],
  });
  const owner = await signInAsManagedOwner(env, accounts);
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  const megan = await signInEmployee(env, "Megan");
  // Megan's items are open to their assignee and to coordinators, so the deciders coordinate.
  const rachel = await signInEmployee(env, "Rachel", [COORDINATOR]);
  const aisha = await signInEmployee(env, "Aisha", ["ADMIN", COORDINATOR]);
  await env.seed.manager(megan.id, rachel.id);
  const orm = databaseFor(env);
  await notificationFlow(orm, { today: approvalToday }).processes.turnOn(
    ADMIN,
    "notifications.task_done",
  );
  const items = [];
  for (const reference of ["Train", "Hotel", "Dinner"]) {
    // Megan can open only her own items. Rachel can open all three as a coordinator.
    const assigneeId = reference === "Dinner" ? rachel.id : megan.id;
    const recordId = await seedItem(orm, { reference, assigneeId });
    items.push({ record: { recordType: "acme.example.Item", recordId } });
  }
  const request = { ...approvalRequest(megan.id), items, requireRejectReason: true };
  const options = {
    today: approvalToday,
    recordTypes: { "acme.example.Item": itemRecordType(orm) },
  };
  await transactWithApprovals(
    orm,
    options,
  )((tx) => approvalService(orm, options).trusted(tx).requestApproval(request));
  const requester = signedIn(orm, { employeeId: megan.id, profiles: ["EMPLOYEE"] });
  const [task] = (await taskService(orm).listMyTasks(requester)).waitingOnOthers;
  return { relay, megan, rachel, aisha, taskId: task!.id };
}

const COORDINATOR = "acme.example.COORDINATOR";

async function signInEmployee(env: TestEnv, firstName: string, permissionProfiles: string[] = []) {
  const credentials = {
    email: `${firstName.toLowerCase()}@example.com`,
    password: TEST_OWNER.password,
  };
  const user = await env.seed.user({ ...credentials, permissionProfiles });
  const employee = await env.seed.employee({
    firstName,
    email: credentials.email,
    userId: user.id,
  });
  const browser = createBrowser(env.url, MANAGED_ASSIGNMENT.publicOrigin);
  expect((await browser.post("/api/auth/sign-in/email", credentials)).status).toBe(200);
  return { id: employee.id, email: credentials.email, browser };
}

function paragraphTextOf(blocks: readonly unknown[]): string {
  return blocks
    .flatMap((block) => {
      if (typeof block !== "object" || block === null) return [];
      const { type, text } = block as { type?: unknown; text?: unknown };
      return type === "paragraph" && typeof text === "string" ? [text] : [];
    })
    .join("\n");
}

function emailTextOf(body: object): string {
  return stringValuesOf(body).join("\n");
}

function stringValuesOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringValuesOf);
  if (typeof value === "object" && value !== null)
    return Object.values(value).flatMap(stringValuesOf);
  return [];
}
