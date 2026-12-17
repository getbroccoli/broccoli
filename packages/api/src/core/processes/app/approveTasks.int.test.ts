import { randomUUID } from "node:crypto";
import type { Orm } from "@getbroccoli/sdk/db";
import type { ApprovalRequest } from "@getbroccoli/sdk/approvals";

import {
  approvalRequest,
  itemApprovalRequest,
  observeApprovals,
  signedIn,
  test,
  expect,
  type TestSeed,
} from "#test/support";

test("approves every chosen task and reports the one that changed", async ({ orm, seed }) => {
  const { mia, manager, flow } = await managerFlow(orm, seed);
  const [sam, ana, raj] = await reportsOf(seed, mia.id, ["Sam", "Ana", "Raj"]);
  const [samTask, anaTask, rajTask] = await requestAll(flow, manager, [sam!, ana!, raj!]);
  const requester = signedIn(orm, { employeeId: ana!.id, profiles: ["EMPLOYEE"] });
  await flow.transact((tx) =>
    flow.approvals.trusted(tx).cancelApproval(requester, {
      record: approvalRequest(ana!.id).record,
      reason: "Ana withdrew this request.",
    }),
  );

  const { decided, failed } = await flow.processes.approveTasks(manager, {
    ids: [samTask!, anaTask!, rajTask!],
  });

  expect(decided.map(({ id }) => id)).toEqual([samTask, rajTask]);
  expect(failed).toEqual([
    { taskId: anaTask, message: "This request changed. Reload and try again." },
  ]);
  expect(flow.finished).toMatchObject([
    { recordId: ana!.id, endedWithoutOutcome: "run_cancelled" },
    { recordId: sam!.id, outcome: { code: "approved", byEmployeeId: mia.id } },
    { recordId: raj!.id, outcome: { code: "approved", byEmployeeId: mia.id } },
  ]);
});

test.for([
  { name: "no tasks", count: 0 },
  { name: "51 tasks", count: 51 },
])("refuses $name", async ({ count }, { orm, seed }) => {
  const { manager, flow } = await managerFlow(orm, seed);

  await expect(
    flow.processes.approveTasks(manager, {
      ids: Array.from({ length: count }, () => randomUUID()),
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Choose 1 to 50 approval tasks.",
    fieldErrors: [{ field: "ids", code: "out_of_range" }],
  });
});

test("refuses a task chosen twice", async ({ orm, seed }) => {
  const { mia, manager, flow } = await managerFlow(orm, seed);
  const [sam] = await reportsOf(seed, mia.id, ["Sam"]);
  const [samTask] = await requestAll(flow, manager, [sam!]);

  await expect(
    flow.processes.approveTasks(manager, { ids: [samTask!, samTask!] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Choose each task once.",
    fieldErrors: [{ field: "ids", code: "duplicate" }],
  });
  expect(flow.finished).toEqual([]);
});

test("approving for others skips only the caller's own request", async ({ orm, seed }) => {
  const { mia, manager, flow } = await managerFlow(orm, seed);
  const [sam, alex] = await reportsOf(seed, mia.id, ["Sam", "Alex"]);
  const [samTask, alexTask] = await requestAll(flow, manager, [sam!, alex!]);
  const admin = signedIn(orm, { employeeId: alex!.id, profiles: ["EMPLOYEE", "ADMIN"] });

  const { decidedIds, failed } = await flow.processes.approveTasks(admin, {
    ids: [samTask!, alexTask!],
    comment: "Mia is on leave.",
    forAssignee: true,
  });

  expect(decidedIds).toEqual([samTask]);
  expect(failed).toEqual([{ taskId: alexTask, message: "You can't decide your own request." }]);
  expect(flow.finished).toMatchObject([
    { recordId: sam!.id, outcome: { byEmployeeId: alex!.id, onBehalfOfEmployeeId: mia.id } },
  ]);
});

test("refuses approving for others without a comment", async ({ orm, seed }) => {
  const { mia, manager, flow } = await managerFlow(orm, seed);
  const [sam, alex] = await reportsOf(seed, mia.id, ["Sam", "Alex"]);
  const [samTask] = await requestAll(flow, manager, [sam!]);
  const admin = signedIn(orm, { employeeId: alex!.id, profiles: ["EMPLOYEE", "ADMIN"] });

  await expect(
    flow.processes.approveTasks(admin, { ids: [samTask!], forAssignee: true }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Add a comment when deciding for someone.",
    fieldErrors: [{ field: "comment", code: "required" }],
  });
  expect(flow.finished).toEqual([]);
});

test("approves every item of an item task", async ({ orm, seed }) => {
  const { mia, manager, flow } = await managerFlow(orm, seed);
  const [sam] = await reportsOf(seed, mia.id, ["Sam"]);
  const { request, lines } = await itemApprovalRequest(seed, sam!.id);
  const [task] = await requestAll(flow, manager, [sam!], () => request);

  await flow.processes.approveTasks(manager, { ids: [task!] });

  expect(flow.finished).toMatchObject([
    {
      outcome: { code: "approved", byEmployeeId: mia.id },
      items: lines.map(({ id }) => ({ recordType: "task", recordId: id, code: "approved" })),
    },
  ]);
});

async function managerFlow(orm: Orm, seed: TestSeed) {
  const mia = await seed.employee({ firstName: "Mia" });
  return {
    mia,
    manager: signedIn(orm, { employeeId: mia.id, profiles: ["EMPLOYEE"] }),
    flow: observeApprovals(orm),
  };
}

async function reportsOf(seed: TestSeed, managerId: string, firstNames: string[]) {
  const reports = [];
  for (const firstName of firstNames) {
    const report = await seed.employee({ firstName });
    await seed.manager(report.id, managerId);
    reports.push(report);
  }
  return reports;
}

/** Requests approval for each requester in turn; returns the manager's task ids in that order. */
async function requestAll(
  flow: ReturnType<typeof observeApprovals>,
  manager: ReturnType<typeof signedIn>,
  requesters: { id: string }[],
  requestOf: (requesterId: string) => ApprovalRequest = approvalRequest,
) {
  const ids = [];
  for (const requester of requesters) {
    const before = new Set((await flow.tasks.listMyTasks(manager)).needsYou.map(({ id }) => id));
    await flow.transact((tx) =>
      flow.approvals.trusted(tx).requestApproval(requestOf(requester.id)),
    );
    const { needsYou } = await flow.tasks.listMyTasks(manager);
    ids.push(needsYou.find(({ id }) => !before.has(id))!.id);
  }
  return ids;
}
