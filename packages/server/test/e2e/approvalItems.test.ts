import { itemRecordType } from "@getbroccoli/module-example";
import { seedItem } from "@getbroccoli/module-example/testing";

import {
  approvalRequest,
  approvalService,
  approvalToday,
  approveReviewedImport,
  createBrowser,
  databaseFor,
  expect,
  MANAGED_ASSIGNMENT,
  signedIn,
  signInAsManagedOwner,
  startManagedEnv,
  taskService,
  test,
  TEST_OWNER,
  type TestEnv,
  transactWithApprovals,
} from "#test/support";
// eslint-disable-next-line broccoliImports/import-rules -- Share the approval page fixture with the approvals test.
import { approvalExample } from "../support/example";

test("the manager decides each expense and the requester sees it partly approved", async () => {
  const { rachel, megan, id, itemIds } = await expenseApproval();

  const form = await rachel.browser.graphql(resultForm, { id });
  expect(await form.json()).toEqual({
    data: {
      task: {
        resultForm: {
          kind: "ITEMS",
          requireRejectReason: true,
          items: ["Train", "Hotel", "Dinner"].map((title, index) => ({
            position: index + 1,
            title,
            openPage: { label: "Open item", path: `/approval-items/${itemIds[index]}` },
          })),
        },
      },
    },
  });

  const decision = await rachel.browser.graphql(decideItems, {
    id,
    items: [
      { position: 1, code: "approved" },
      { position: 2, code: "rejected", comment: "No receipt" },
      { position: 3, code: "approved" },
    ],
  });
  expect(await decision.json()).toMatchObject({
    data: {
      tasks: {
        markDone: { historyLine: { reason: "Partly approved: 2 of 3" }, error: null },
      },
    },
  });

  const decided = await megan.browser.graphql(decidedTask, { id });
  expect(await decided.json()).toMatchObject({
    data: {
      task: {
        status: "DONE",
        result: { code: "partly_approved", label: "Partly approved" },
        approval: {
          items: [
            { position: 1, title: "Train", code: "approved", comment: null },
            { position: 2, title: "Hotel", code: "rejected", comment: "No receipt" },
            { position: 3, title: "Dinner", code: "approved", comment: null },
          ],
        },
        processRun: { outcome: { code: "partly_approved" } },
      },
    },
  });
});

test("bulk approval reports success without returning a task the admin cannot read", async () => {
  const { rachel, aisha, id } = await expenseApproval();

  const decision = await aisha.browser.graphql(approveFor, { id });

  expect(await decision.json()).toEqual({
    data: {
      tasks: {
        approve: { decided: [], decidedIds: [id], failed: [], error: null },
      },
    },
  });
  const decided = await rachel.browser.graphql(decidedTask, { id });
  expect(await decided.json()).toMatchObject({
    data: {
      task: {
        status: "DONE",
        result: { code: "approved" },
        approval: { items: [{ code: "approved" }, { code: "approved" }, { code: "approved" }] },
      },
    },
  });
});

test("bulk approval refuses a malformed id and leaves the real approval open", async () => {
  const { rachel, id } = await expenseApproval();

  const decision = await rachel.browser.graphql(approveAll, { ids: ["not-a-task-id", id] });

  expect(await decision.json()).toEqual({
    data: {
      tasks: {
        approve: {
          decided: [],
          decidedIds: [],
          failed: [],
          error: {
            __typename: "InvalidInputError",
            message: "Choose valid task IDs.",
            fields: [{ field: "ids", code: "invalid" }],
          },
        },
      },
    },
  });
  const open = await rachel.browser.graphql(decidedTask, { id });
  expect(await open.json()).toMatchObject({ data: { task: { status: "TO_DO", result: null } } });
});

test("deciding for someone returns no task the admin cannot read", async () => {
  const { rachel, aisha, id } = await expenseApproval();

  const decision = await aisha.browser.graphql(markDoneFor, { id });

  expect(await decision.json()).toEqual({
    data: { tasks: { markDone: { task: null, historyLine: null, error: null } } },
  });
  const decided = await rachel.browser.graphql(decidedTask, { id });
  expect(await decided.json()).toMatchObject({
    data: { task: { status: "DONE", result: { code: "approved" } } },
  });
});

const resultForm = `query($id: ID!) {
  task(id: $id) {
    resultForm { kind requireRejectReason items { position title openPage { label path } } }
  }
}`;

const decideItems = `mutation($id: ID!, $items: [TaskItemResultInput!]!) {
  tasks { markDone(input: { id: $id, result: { items: $items } }) {
    task { id } historyLine { reason } error { __typename }
  } }
}`;

const decidedTask = `query($id: ID!) {
  task(id: $id) {
    status
    result { code label }
    approval { items { position title code comment } }
    processRun { outcome { code } }
  }
}`;

const approveFor = `mutation($id: ID!) {
  tasks { approve(input: { ids: [$id], comment: "Rachel is on leave.", forAssignee: true }) {
    decided { id title } decidedIds failed { taskId message } error { __typename }
  } }
}`;

const approveAll = `mutation($ids: [ID!]!) {
  tasks { approve(input: { ids: $ids }) {
    decided { id } decidedIds failed { taskId message }
    error { __typename ... on Error { message } ... on InvalidInputError { fields { field code } } }
  } }
}`;

const markDoneFor = `mutation($id: ID!) {
  tasks { markDone(input: {
    id: $id
    result: { items: [
      { position: 1, code: "approved" }
      { position: 2, code: "approved" }
      { position: 3, code: "approved" }
    ], comment: "Rachel is on leave." }
    forAssignee: true
  }) {
    task { id } historyLine { reason } error { __typename }
  } }
}`;

/** Megan asks her manager Rachel to approve three expenses; Aisha is an admin. */
async function expenseApproval() {
  const { env, accounts } = await startManagedEnv({ modules: [approvalExample] });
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
  const itemIds = [];
  for (const reference of ["Train", "Hotel", "Dinner"]) {
    itemIds.push(await seedItem(orm, { reference, assigneeId: megan.id }));
  }
  const request = {
    ...approvalRequest(megan.id),
    items: itemIds.map((recordId) => ({ record: { recordType: "acme.example.Item", recordId } })),
    requireRejectReason: true,
  };
  const options = {
    today: approvalToday,
    recordTypes: { "acme.example.Item": itemRecordType(orm) },
  };
  await transactWithApprovals(
    orm,
    options,
  )((tx) => approvalService(orm, options).trusted(tx).requestApproval(request));
  const requester = signedIn(orm, { employeeId: megan.id, profiles: ["EMPLOYEE"] });
  const {
    waitingOnOthers: [task],
  } = await taskService(orm).listMyTasks(requester);
  return { megan, rachel, aisha, id: task!.id, itemIds };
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
  return { id: employee.id, browser };
}
