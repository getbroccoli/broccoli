import {
  approvalParticipants,
  approvalRequest,
  expect,
  observeApprovals,
  test,
} from "#test/support";

test("moving an approval asks whoever approves now and closes the old task with the reason", async ({
  orm,
  seed,
}) => {
  const { sam, mia, manager } = await approvalParticipants(orm, seed);
  const { approvals, tasks, transact, finished } = observeApprovals(orm);
  const request = approvalRequest(sam.id);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;

  const moved = await transact((tx) =>
    approvals
      .trusted(tx)
      .moveApproval({ fromEmployeeId: mia.id, reason: "Sam's manager changed.", request }),
  );

  expect(moved).toBe(true);
  expect(await tasks.readTask(manager, task!.id)).toMatchObject({
    status: "cancelled",
    cancelReason: "Sam's manager changed.",
  });
  expect((await tasks.listMyTasks(manager)).needsYou).toMatchObject([{ title: request.title }]);
  expect(finished).toMatchObject([{ outcome: null, endedWithoutOutcome: "replaced" }]);
});

test("an approval that waits on someone else does not move", async ({ orm, seed }) => {
  const { sam, manager } = await approvalParticipants(orm, seed);
  const { approvals, tasks, transact, finished } = observeApprovals(orm);
  const request = approvalRequest(sam.id);
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [task] = (await tasks.listMyTasks(manager)).needsYou;

  const moved = await transact((tx) =>
    approvals.trusted(tx).moveApproval({ fromEmployeeId: sam.id, reason: "Not theirs.", request }),
  );

  expect(moved).toBe(false);
  expect((await tasks.listMyTasks(manager)).needsYou).toMatchObject([{ id: task!.id }]);
  expect(finished).toEqual([]);
});
