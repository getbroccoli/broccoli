import type { Orm } from "@getbroccoli/sdk/db";

import {
  approvalRequest,
  observeApprovals,
  signedIn,
  test,
  expect,
  type TestSeed,
} from "#test/support";

test("an admin decides for the assignee, who keeps the task", async ({ orm, seed }) => {
  const { jo, alex, admin, holder, task, tasks } = await joHoldsSamsRequest(orm, seed);

  await tasks.markDone(admin, task.id, { result: onLeave, forAssignee: true });

  expect(await tasks.readTask(holder, task.id)).toMatchObject({
    status: "done",
    assigneeEmployeeId: jo.id,
    doneByEmployeeId: alex.id,
    result: { code: "approved", comment: "on leave" },
  });
});

test("tells the feature who decided and for whom", async ({ orm, seed }) => {
  const { jo, alex, admin, task, tasks, finished } = await joHoldsSamsRequest(orm, seed);

  await tasks.markDone(admin, task.id, { result: onLeave, forAssignee: true });

  expect(finished).toMatchObject([
    {
      outcome: {
        code: "approved",
        comment: "on leave",
        byEmployeeId: alex.id,
        onBehalfOfEmployeeId: jo.id,
      },
      items: [],
    },
  ]);
});

test("writes who decided for whom to the task's history", async ({ orm, seed }) => {
  const { admin, task, tasks } = await joHoldsSamsRequest(orm, seed);

  const { historyLine } = await tasks.markDone(admin, task.id, {
    result: onLeave,
    forAssignee: true,
  });

  expect(historyLine.reason).toBe("Approved by Alex for Jo: on leave");
});

test("refuses someone without the right to approve for others", async ({ orm, seed }) => {
  const { alex, holder, task, tasks } = await joHoldsSamsRequest(orm, seed);
  const employee = signedIn(orm, { employeeId: alex.id, profiles: ["EMPLOYEE"] });

  await expect(
    tasks.markDone(employee, task.id, { result: onLeave, forAssignee: true }),
  ).rejects.toMatchObject({ message: "You don't have permission to approve for others." });
  expect(await tasks.readTask(holder, task.id)).toMatchObject({ status: "to_do" });
});

test("refuses an admin deciding their own request for its assignee", async ({ orm, seed }) => {
  const { sam, task, tasks } = await joHoldsSamsRequest(orm, seed);
  const samAsAdmin = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE", "ADMIN"] });

  await expect(
    tasks.markDone(samAsAdmin, task.id, { result: onLeave, forAssignee: true }),
  ).rejects.toMatchObject({ message: "You can't decide your own request." });
});

test("refuses deciding for the assignee when the caller is the assignee", async ({ orm, seed }) => {
  const { jo, task, tasks } = await joHoldsSamsRequest(orm, seed);
  const joAsAdmin = signedIn(orm, { employeeId: jo.id, profiles: ["EMPLOYEE", "ADMIN"] });

  await expect(
    tasks.markDone(joAsAdmin, task.id, { result: onLeave, forAssignee: true }),
  ).rejects.toMatchObject({ message: "You already hold this task." });
});

test("refuses deciding for the assignee without a comment", async ({ orm, seed }) => {
  const { admin, task, tasks } = await joHoldsSamsRequest(orm, seed);

  await expect(
    tasks.markDone(admin, task.id, {
      result: { code: "approved", comment: "  " },
      forAssignee: true,
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Add a comment when deciding for someone.",
    fieldErrors: [{ field: "result.comment", code: "required" }],
  });
});

test("refuses a sole founder deciding their own request for themselves", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const sam = await seed.employee({ firstName: "Sam", userId: owner.user!.userId });
  const founder = signedIn(orm, { employeeId: sam.id, profiles: ["EMPLOYEE", "OWNER"] });
  const { transact, approvals, tasks } = observeApprovals(orm);
  await transact((tx) => approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const [task] = (await tasks.listMyTasks(founder)).needsYou;

  await expect(
    tasks.markDone(founder, task!.id, { result: onLeave, forAssignee: true }),
  ).rejects.toMatchObject({ message: "You can't decide your own request." });
});

const onLeave = { code: "approved", comment: " on leave " };

/** Sam's request waits on their manager Jo; Alex is an admin. */
async function joHoldsSamsRequest(orm: Orm, seed: TestSeed) {
  const sam = await seed.employee({ firstName: "Sam" });
  const jo = await seed.employee({ firstName: "Jo" });
  const alex = await seed.employee({ firstName: "Alex" });
  await seed.manager(sam.id, jo.id);
  const flow = observeApprovals(orm);
  await flow.transact((tx) => flow.approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const holder = signedIn(orm, { employeeId: jo.id, profiles: ["EMPLOYEE"] });
  const [task] = (await flow.tasks.listMyTasks(holder)).needsYou;
  return {
    ...flow,
    holder,
    sam,
    jo,
    alex,
    admin: signedIn(orm, { employeeId: alex.id, profiles: ["EMPLOYEE", "ADMIN"] }),
    task: task!,
  };
}
