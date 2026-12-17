import {
  actingAs,
  ADMIN,
  approvalParticipants,
  approvalRequest,
  approvalService,
  approvalToday,
  itemApprovalRequest,
  taskService,
  employeeServices,
  observeApprovals,
  transactWithApprovals,
  test,
  SYSTEM,
  signedIn,
  expect,
} from "#test/support";
import { MANAGER_APPROVAL } from "@getbroccoli/sdk/approvals";

test("rejecting an approval delivers the outcome and decider to the feature before commit", async ({
  orm,
  seed,
}) => {
  const { sam, mia, manager } = await approvalParticipants(orm, seed);
  const { transact, finished, approvals, tasks, processes } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const {
    needsYou: [task],
  } = await tasks.listMyTasks(manager);
  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);

  await tasks.markDone(manager, task!.id, { result: rejection });

  expect(finished).toEqual([
    {
      approvalProcessKey: MANAGER_APPROVAL,
      recordType: "employee",
      recordId: sam.id,
      runId: run!.id,
      outcome: { ...rejection, byEmployeeId: mia.id, onBehalfOfEmployeeId: null },
      items: [],
      endedWithoutOutcome: null,
    },
  ]);
});

test("writes the decision to the task's history as its outcome", async ({ orm, seed }) => {
  const { sam, manager } = await approvalParticipants(orm, seed);
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const {
    needsYou: [task],
  } = await tasks.listMyTasks(manager);

  const { historyLine } = await tasks.markDone(manager, task!.id, { result: rejection });

  expect(historyLine.reason).toBe("Rejected — Clashes with the release week.");
});

test("refuses an empty item answer array on a choice approval", async ({ orm, seed }) => {
  const { sam, manager } = await approvalParticipants(orm, seed);
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;

  await expect(
    tasks.markDone(manager, task!.id, { result: { code: "approved", items: [] } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "result.items", code: "not_asked" }],
  });

  expect(await tasks.readTask(manager, task!.id)).toMatchObject({ status: "to_do", result: null });
});

test("refuses the requester's decision when they act as the approval's assignee", async ({
  orm,
  seed,
}) => {
  const { sam, mia, manager } = await approvalParticipants(orm, seed);
  const requester = signedIn(orm, { employeeId: sam.id, profiles: ["OWNER"] });
  const acting = actingAs(orm, { actor: requester, employeeId: mia.id });
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;

  await expect(
    tasks.markDone(acting, task!.id, { result: { code: "approved" } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You can't decide your own request.",
  });

  expect(await tasks.readTask(manager, task!.id)).toMatchObject({ status: "to_do", result: null });
});

test("rolls back the decision when the feature cannot finish the approval", async ({
  orm,
  seed,
}) => {
  const { sam, manager } = await approvalParticipants(orm, seed);
  const transact = transactWithApprovals(orm, { today: approvalToday }, (_tx, events) => {
    if (events.some(({ type }) => type === "approvals.approval_finished")) {
      throw new Error("Cannot update the requested record");
    }
    return Promise.resolve();
  });
  await transact((tx) => approvalService(orm).trusted(tx).requestApproval(approvalRequest(sam.id)));
  const tasks = taskService(orm, { transact });
  const {
    needsYou: [task],
  } = await tasks.listMyTasks(manager);

  await expect(tasks.markDone(manager, task!.id, { result: rejection })).rejects.toThrow(
    "Cannot update the requested record",
  );

  expect(await tasks.readTask(manager, task!.id)).toMatchObject({ status: "to_do", result: null });
});

test("asks the requester to approve their own request when nobody else can", async ({
  orm,
  seed,
}) => {
  await seed.owner();
  const user = await seed.user({ email: "sam@example.com" });
  const sam = await seed.employee({ firstName: "Sam", userId: user.id });
  const { transact, finished, approvals, processes } = observeApprovals(orm);

  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));

  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  expect(run).toMatchObject({ status: "in_progress" });
  expect((await processes.readRun(ADMIN, run!.id)).steps).toMatchObject([
    {
      assigneeNote: "assignee_is_requester_because_no_other_approver",
      task: { assigneeEmployeeId: sam.id, status: "to_do" },
    },
  ]);
  expect(finished).toEqual([]);
});

test("finishes without an outcome when the requester cannot sign in and nobody else can approve", async ({
  orm,
  seed,
}) => {
  await seed.owner();
  const sam = await seed.employee({ firstName: "Sam" });
  const { transact, finished, approvals, processes } = observeApprovals(orm);

  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));

  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  expect(run).toMatchObject({ status: "finished" });
  const { steps } = await processes.readRun(ADMIN, run!.id);
  expect(steps).toMatchObject([{ status: "step_skipped", task: null }]);
  expect(finished).toEqual([
    {
      approvalProcessKey: MANAGER_APPROVAL,
      recordType: "employee",
      recordId: sam.id,
      runId: run!.id,
      outcome: null,
      items: [],
      endedWithoutOutcome: "no_approver",
    },
  ]);
});

test("uses the sole approver fallback for a requester UUID in uppercase", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const sam = await seed.employee({ userId: owner.user!.userId });
  const { transact, approvals, processes } = observeApprovals(orm);
  const request = { ...approvalRequest(sam.id), requesterEmployeeId: sam.id.toUpperCase() };

  await transact((tx) => approvals.trusted(tx).requestApproval(request));

  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  expect((await processes.readRun(ADMIN, run!.id)).steps).toMatchObject([
    {
      assigneeNote: "assignee_is_requester_because_no_other_approver",
      task: { assigneeEmployeeId: sam.id, status: "to_do" },
    },
  ]);
});

test("names the fallback when the requester approves their own request", async ({ orm, seed }) => {
  await seed.owner();
  const user = await seed.user({ email: "sam@example.com" });
  const sam = await seed.employee({ firstName: "Sam", userId: user.id });
  const requester = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE"] });
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [task] = (await tasks.listMyTasks(requester)).needsYou;

  const { historyLine } = await tasks.markDone(requester, task!.id, {
    result: { code: "approved", comment: null },
  });

  expect(historyLine.reason).toBe("approved by Sam, no other approver");
});

test("leaves a sole approver's choice task open after an unlisted result code", async ({
  orm,
  seed,
}) => {
  await seed.owner();
  const user = await seed.user({ email: "sam@example.com" });
  const sam = await seed.employee({ firstName: "Sam", userId: user.id });
  const requester = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE"] });
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [task] = (await tasks.listMyTasks(requester)).needsYou;

  await expect(
    tasks.markDone(requester, task!.id, { result: { code: "constructor" } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "result.code", code: "unknown" }],
  });

  expect(await tasks.readTask(requester, task!.id)).toMatchObject({
    status: "to_do",
    result: null,
  });
});

test("history keeps the item counts and the fallback note when the requester decides", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const sam = await seed.employee({ firstName: "Sam", userId: owner.user!.userId });
  const requester = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE", "OWNER"] });
  const { request } = await itemApprovalRequest(seed, sam.id);
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [task] = (await tasks.listMyTasks(requester)).needsYou;

  const { historyLine } = await tasks.markDone(requester, task!.id, {
    result: {
      items: [
        { position: 1, code: "approved" },
        { position: 2, code: "rejected", comment: "No receipt" },
        { position: 3, code: "approved" },
      ],
      comment: null,
    },
  });

  expect(historyLine.reason).toContain("Partly approved: 2 of 3");
  expect(historyLine.reason).toContain("no other approver");
});

test("finishes the approval without an outcome when the daily pass cancels its run", async ({
  orm,
  seed,
}) => {
  const { sam, mia } = await approvalParticipants(orm, seed);
  const { transact, finished, approvals, processes } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  await employeeServices(orm).deleteEmployee(ADMIN, { id: mia.id });

  await processes.startDueRuns(SYSTEM, approvalToday());

  expect(finished).toMatchObject([
    {
      recordId: sam.id,
      runId: run!.id,
      outcome: null,
      items: [],
      endedWithoutOutcome: "run_cancelled",
    },
  ]);
});

test("cancelling a run after its decision clears the outcome for the feature and the task reader", async ({
  orm,
  seed,
}) => {
  const { sam, requester, manager } = await approvalParticipants(orm, seed);
  const record = await seed.task({ assigneeEmployeeId: sam.id, subjectEmployeeId: sam.id });
  const request = {
    ...approvalRequest(sam.id),
    record: { recordType: "task", recordId: record.id },
  };
  const { transact, finished, approvals, tasks, processes } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [decision] = (await tasks.listMyTasks(manager)).needsYou;
  await tasks.deleteTask(requester, record.id);
  await tasks.markDone(manager, decision!.id, { result: { code: "approved", comment: null } });

  await processes.startDueRuns(SYSTEM, approvalToday());

  expect(finished).toMatchObject([
    {
      recordType: "task",
      recordId: record.id,
      outcome: null,
      endedWithoutOutcome: "run_cancelled",
    },
  ]);
  const progress = await processes.readStepProgress(manager, [decision!.id]);
  expect(progress.get(decision!.id)).toMatchObject({ status: "cancelled", outcome: null });
});

const rejection = { code: "rejected", comment: "Clashes with the release week." };
