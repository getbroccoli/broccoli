import { ADMIN, eventProcess, processService, seedProcess } from "@getbroccoli/api/testing";
import { itemRecordType } from "@getbroccoli/module-example";
import { seedItem } from "@getbroccoli/module-example/testing";
import { sql } from "@getbroccoli/sdk/db";
import { onTestFinished } from "vitest";

import {
  approvalRequest,
  approvalService,
  approvalToday,
  approveReviewedImport,
  connectDatabase,
  createBrowser,
  createLogger,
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
  uploadPath,
} from "#test/support";
// eslint-disable-next-line broccoliImports/import-rules -- Share the approval page fixture with the live read test.
import { approvalExample } from "../support/example";

test("the manager and requester both see who rejected the task and why", async () => {
  const { env, accounts } = await startManagedEnv();
  const owner = await signInAsManagedOwner(env, accounts);
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  const sam = await signInEmployee(env, "Sam");
  const mia = await signInEmployee(env, "Mia");
  await env.seed.manager(sam.id, mia.id);
  const db = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => db.close());
  const requester = signedIn(db.orm, { employeeId: sam.id, profiles: ["EMPLOYEE"] });
  const transact = transactWithApprovals(db.orm, { today: approvalToday });
  await transact((tx) =>
    approvalService(db.orm).trusted(tx).requestApproval(approvalRequest(sam.id)),
  );
  const {
    waitingOnOthers: [task],
  } = await taskService(db.orm).listMyTasks(requester);
  const id = task!.id;
  const comment = "Clashes with the release week.";

  const decision = await mia.browser.graphql(
    `mutation Reject($id: ID!, $comment: String!) {
    tasks { markDone(input: { id: $id, result: { code: "rejected", comment: $comment } }) {
      task { id } error { __typename }
    } }
  }`,
    { id, comment },
  );
  expect(await decision.json()).toEqual({
    data: { tasks: { markDone: { task: { id }, error: null } } },
  });

  for (const reader of [mia, sam]) {
    const response = await reader.browser.graphql(
      `query Task($id: ID!) {
      task(id: $id) {
        approval { recordType recordId attachments { canChange } }
        processRun { status outcome { label comment decidedBy { id } } }
      }
    }`,
      { id },
    );
    expect(await response.json()).toEqual({
      data: {
        task: {
          approval: { recordType: "EMPLOYEE", recordId: sam.id, attachments: null },
          processRun: {
            status: "FINISHED",
            outcome: { label: "Rejected", comment, decidedBy: { id: mia.id } },
          },
        },
      },
    });
  }
});

test("reads only the approval subject the current task reader can see", async () => {
  // Unshared, so Rachel, Megan's manager, reaches it through no grant.
  const { megan, rachel, id, recordId } = await itemApproval([], "false");
  const reader = await megan.browser.graphql(approvalTask, { id });
  const other = await rachel.browser.graphql(approvalTask, { id });

  expect(await reader.json()).toMatchObject({
    data: {
      task: {
        approval: {
          recordType: "acme.example.Item",
          recordId,
          descriptionMarkdown: "Megan’s claim",
          attachments: { canChange: false, attachments: { edges: [] } },
          openPage: { label: "Open item", path: "/approval-items/" + encodeURIComponent(recordId) },
        },
      },
    },
  });
  expect(await other.json()).toMatchObject({
    data: {
      task: {
        approval: {
          recordType: null,
          recordId: null,
          descriptionMarkdown: null,
          attachments: null,
          openPage: null,
        },
      },
    },
  });
});

test("withholds a gone approval subject even with whole-type read access", async () => {
  const { megan, id, recordId, orm } = await itemApproval(["acme.example.COORDINATOR"]);
  await orm.execute(sql`delete from example_items where id = ${recordId}`);

  const response = await megan.browser.graphql(approvalTask, { id });

  expect(await response.json()).toMatchObject({
    data: {
      task: {
        approval: {
          recordType: null,
          recordId: null,
          descriptionMarkdown: null,
          attachments: null,
          openPage: null,
        },
      },
    },
  });
});

test("keeps a decided approval and its comment in the task panel response", async () => {
  const { megan, rachel, id, recordId, coordinator } = await itemApproval();
  const upload = await coordinator.browser.post(
    uploadPath(recordId, "receipt.pdf"),
    Buffer.from("%PDF-1.7\n"),
  );
  expect(upload.status).toBe(201);
  const { attachment } = (await upload.json()) as { attachment: { id: string; url: string } };
  const comment = "A receipt alone does not establish approval.";

  const decided = await rachel.browser.graphql(
    `mutation($id: ID!, $comment: String!) {
      tasks { markDone(input: { id: $id, result: { code: "rejected", comment: $comment } }) {
        task { id } error { __typename }
      } }
    }`,
    { id, comment },
  );
  expect(await decided.json()).toEqual({
    data: { tasks: { markDone: { task: { id }, error: null } } },
  });

  const response = await megan.browser.graphql(approvalTask, { id });
  expect(await response.json()).toMatchObject({
    data: {
      task: {
        approval: {
          recordId,
          attachments: {
            canChange: false,
            attachments: {
              edges: [{ node: { id: attachment.id, url: attachment.url } }],
            },
          },
        },
        processRun: { outcome: { code: "rejected", comment, decidedBy: { id: rachel.id } } },
      },
    },
  });
  expect((await megan.browser.get(attachment.url)).status).toBe(200);
});

test("does not classify a module decision as a built-in approval", async () => {
  const { env, accounts } = await startManagedEnv({ modules: [approvalExample] });
  const owner = await signInAsManagedOwner(env, accounts);
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  const megan = await signInEmployee(env, "Megan");
  const orm = databaseFor(env);
  const definition = eventProcess("employees.added");
  definition.steps[0]!.key = "decide";
  definition.steps[0]!.task.resultForm = {
    kind: "choice",
    display: "buttons",
    options: [
      { code: "approved", label: "Approve", commentRequired: false },
      { code: "rejected", label: "Reject", commentRequired: true },
    ],
  };
  const { key } = await seedProcess(orm, { key: "acme.example.decide", definition });
  const run = await processService(orm).startRun(ADMIN, { processKey: key, recordId: megan.id });

  const response = await megan.browser.graphql(approvalTask, { id: run.steps[0]!.task!.id });

  expect(await response.json()).toMatchObject({ data: { task: { approval: null } } });
});

const approvalTask = `query($id: ID!) {
  task(id: $id) {
    approval {
      recordType recordId descriptionMarkdown
      openPage { label path }
      attachments { canChange attachments { edges { node { id url } } } }
    }
    processRun { outcome { code comment decidedBy { id } } }
  }
}`;

async function itemApproval(requesterProfiles: string[] = [], shared = "true") {
  const { env, accounts } = await startManagedEnv({ modules: [approvalExample] });
  const owner = await signInAsManagedOwner(env, accounts);
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  const megan = await signInEmployee(env, "Megan", requesterProfiles);
  const rachel = await signInEmployee(env, "Rachel");
  const coordinator = await signInEmployee(env, "Aisha", ["acme.example.COORDINATOR"]);
  await env.seed.manager(megan.id, rachel.id);
  const orm = databaseFor(env);
  const recordId = await seedItem(orm, { reference: "I-2", assigneeId: megan.id, shared });
  const request = {
    ...approvalRequest(megan.id),
    record: { recordType: "acme.example.Item", recordId },
  } as const;
  await transactWithApprovals(orm, {
    today: approvalToday,
    recordTypes: { "acme.example.Item": itemRecordType(orm) },
  })((tx) => approvalService(orm).trusted(tx).requestApproval(request));
  const requester = signedIn(orm, { employeeId: megan.id, profiles: ["EMPLOYEE"] });
  const {
    waitingOnOthers: [task],
  } = await taskService(orm).listMyTasks(requester);
  return { megan, rachel, coordinator, id: task!.id, recordId, orm };
}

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
