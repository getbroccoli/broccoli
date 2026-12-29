import {
  ADMIN,
  approvalParticipants,
  approvalRequest,
  expect,
  observeApprovals,
  test,
} from "#test/support";
import { MANAGER_APPROVAL } from "@getbroccoli/sdk/approvals";

test("cancelling an approval ends its run and task and tells the feature it ended without an outcome", async ({
  orm,
  seed,
}) => {
  const { sam, requester, manager } = await approvalParticipants(orm, seed);
  const { approvals, processes, tasks, transact, finished } = observeApprovals(orm);
  const request = approvalRequest(sam.id);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [run] = await processes.listRuns(ADMIN, MANAGER_APPROVAL);
  const [task] = (await tasks.listMyTasks(manager)).needsYou;
  const reason = "Sam withdrew this request.";

  const cancelled = await transact((tx) =>
    approvals.trusted(tx).cancelApproval(requester, { record: request.record, reason }),
  );

  expect(cancelled).toEqual({ runId: run!.id });
  expect(await processes.listRuns(ADMIN, MANAGER_APPROVAL)).toMatchObject([
    {
      id: run!.id,
      status: "cancelled",
      cancelCause: "cancelled_because_record_was_withdrawn",
      cancelReason: reason,
      cancelledByEmployeeId: sam.id,
    },
  ]);
  expect(await tasks.readTask(manager, task!.id)).toMatchObject({
    status: "cancelled",
    cancelReason: reason,
  });
  expect(finished).toEqual([
    {
      ...request.record,
      approvalProcessKey: MANAGER_APPROVAL,
      runId: run!.id,
      outcome: null,
      items: [],
      endedWithoutOutcome: "run_cancelled",
    },
  ]);
});

test("cancelling a replaced request says a newer request replaced it", async ({ orm, seed }) => {
  const { sam, requester, manager } = await approvalParticipants(orm, seed);
  const { approvals, processes, tasks, transact, finished } = observeApprovals(orm);
  const request = approvalRequest(sam.id);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;

  await transact((tx) =>
    approvals.trusted(tx).cancelApproval(requester, { record: request.record, reason: "replaced" }),
  );

  expect(await processes.listRuns(ADMIN, MANAGER_APPROVAL)).toMatchObject([
    {
      status: "cancelled",
      cancelCause: "cancelled_because_request_was_replaced",
      cancelReason: "Replaced by a newer request",
    },
  ]);
  expect(await tasks.readTask(manager, task!.id)).toMatchObject({
    status: "cancelled",
    cancelReason: "Replaced by a newer request",
  });
  expect(finished).toMatchObject([{ outcome: null, items: [], endedWithoutOutcome: "replaced" }]);
});

test("replacing a request its approver already decided returns null and keeps the decision", async ({
  orm,
  seed,
}) => {
  const { sam, requester, manager } = await approvalParticipants(orm, seed);
  const { approvals, processes, tasks, transact, finished } = observeApprovals(orm);
  const request = approvalRequest(sam.id);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;
  await tasks.markDone(manager, task!.id, { result: { code: "approved", comment: null } });

  const cancelled = await transact((tx) =>
    approvals.trusted(tx).cancelApproval(requester, { record: request.record, reason: "replaced" }),
  );

  expect(cancelled).toBeNull();
  expect(await processes.listRuns(ADMIN, MANAGER_APPROVAL)).toMatchObject([{ status: "finished" }]);
  expect(finished).toMatchObject([{ outcome: { code: "approved" }, endedWithoutOutcome: null }]);
});

test("cancelling a record with no approval in progress returns null and leaves other approvals alone", async ({
  orm,
  seed,
}) => {
  const { sam, mia, requester } = await approvalParticipants(orm, seed);
  const { approvals, processes, transact, finished } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const before = await processes.listRuns(ADMIN, MANAGER_APPROVAL);

  const cancelled = await transact((tx) =>
    approvals.trusted(tx).cancelApproval(requester, {
      record: { recordType: "employee", recordId: mia.id },
      reason: "Request withdrawn.",
    }),
  );

  expect(cancelled).toBeNull();
  expect(await processes.listRuns(ADMIN, MANAGER_APPROVAL)).toEqual(before);
  expect(finished).toEqual([]);
});
