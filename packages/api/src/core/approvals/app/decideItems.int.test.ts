import type { Orm } from "@getbroccoli/sdk/db";

import {
  approvalParticipants,
  itemApprovalRequest,
  observeApprovals,
  test,
  expect,
  type TestSeed,
} from "#test/support";

test("deciding each item finishes the approval as partly approved", async ({ orm, seed }) => {
  const { mia, manager, task, tasks } = await itemTask(orm, seed);

  await tasks.markDone(manager, task.id, { result: { items: twoOfThree, comment: "See notes." } });

  expect(await tasks.readTask(manager, task.id)).toMatchObject({
    status: "done",
    doneByEmployeeId: mia.id,
    result: { code: "partly_approved", comment: "See notes." },
  });
});

test("tells the feature the overall outcome and each item's decision in order", async ({
  orm,
  seed,
}) => {
  const { mia, manager, task, lines, tasks, finished } = await itemTask(orm, seed);

  await tasks.markDone(manager, task.id, { result: { items: twoOfThree, comment: null } });

  expect(finished).toMatchObject([
    {
      outcome: {
        code: "partly_approved",
        comment: null,
        byEmployeeId: mia.id,
        onBehalfOfEmployeeId: null,
      },
      items: [
        { recordType: "task", recordId: lines[0]!.id, code: "approved" },
        { recordType: "task", recordId: lines[1]!.id, code: "rejected", comment: "No receipt" },
        { recordType: "task", recordId: lines[2]!.id, code: "approved" },
      ],
      endedWithoutOutcome: null,
    },
  ]);
  expect(finished[0]!.items[0]).not.toHaveProperty("comment");
});

test("writes how many items were approved to the task's history", async ({ orm, seed }) => {
  const { manager, task, tasks } = await itemTask(orm, seed);

  const { historyLine } = await tasks.markDone(manager, task.id, {
    result: { items: twoOfThree, comment: null },
  });

  expect(historyLine.reason).toBe("Partly approved: 2 of 3");
});

test("shows each item's title and decision on the decided task", async ({ orm, seed }) => {
  const { manager, task, tasks, processes, lines } = await itemTask(orm, seed);
  await tasks.markDone(manager, task.id, { result: { items: twoOfThree, comment: null } });

  const decisions = await processes.readTaskDecisionItems(manager, [task.id]);

  expect(decisions.get(task.id)).toMatchObject({
    requireRejectReason: true,
    items: [
      {
        position: 1,
        title: "Train to Leeds",
        recordType: "task",
        recordId: lines[0]!.id,
        descriptionMarkdown: "- Date: 17 Dec 2026",
        code: "approved",
        comment: null,
        notes: ["Over the Meals limit"],
      },
      { position: 2, title: "Hotel in Leeds", code: "rejected", comment: "No receipt", notes: [] },
      { position: 3, title: "Team dinner", code: "approved", comment: null, notes: [] },
    ],
  });
});

test("names nothing about an item the approver cannot open", async ({ orm, seed }) => {
  const { manager, task, processes } = await itemTask(orm, seed, { hidden: 1 });

  const decisions = await processes.readTaskDecisionItems(manager, [task.id]);

  expect(decisions.get(task.id)!.items[1]).toEqual({
    position: 2,
    readable: false,
    title: null,
    recordType: null,
    recordId: null,
    descriptionMarkdown: null,
    openPage: null,
    code: null,
    comment: null,
    notes: [],
  });
});

test("bulk approval leaves a request with a warning to decide by hand", async ({ orm, seed }) => {
  const { manager, task, tasks, processes } = await itemTask(orm, seed);

  const { decidedIds, failed } = await processes.approveTasks(manager, { ids: [task.id] });

  expect(decidedIds).toEqual([]);
  expect(failed).toEqual([
    { taskId: task.id, message: "Not approved: has warnings. Open it to decide." },
  ]);
  expect(await tasks.readTask(manager, task.id)).toMatchObject({ status: "to_do" });
});

test("refuses a decision on an item the approver cannot open", async ({ orm, seed }) => {
  const { manager, task, tasks } = await itemTask(orm, seed, { hidden: 1 });

  await expect(
    tasks.markDone(manager, task.id, { result: { items: twoOfThree, comment: null } }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message:
      "You can't open every item, so you can't decide. Ask whoever sent this to withdraw it and send it again.",
  });
  expect(await tasks.readTask(manager, task.id)).toMatchObject({ status: "to_do" });
});

test("refuses to reject an item without a reason", async ({ orm, seed }) => {
  const { manager, task, tasks } = await itemTask(orm, seed);
  const withoutReason = twoOfThree.map((item) => ({ ...item, comment: null }));

  await expect(
    tasks.markDone(manager, task.id, { result: { items: withoutReason, comment: null } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Add a reason to reject an item.",
    fieldErrors: [{ field: "items", code: "reason_required" }],
  });
});

test("refuses one decision for the whole task when it asks about each item", async ({
  orm,
  seed,
}) => {
  const { manager, task, tasks } = await itemTask(orm, seed);

  await expect(
    tasks.markDone(manager, task.id, { result: { code: "approved", comment: null } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Decide every item.",
    fieldErrors: [{ field: "items", code: "missing" }],
  });
});

test("refuses a decision that skips an item", async ({ orm, seed }) => {
  const { manager, task, tasks } = await itemTask(orm, seed);

  await expect(
    tasks.markDone(manager, task.id, {
      result: { items: twoOfThree.slice(0, 2), comment: null },
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", message: "Decide every item." });
});

const twoOfThree = [
  { position: 1, code: "approved" },
  { position: 2, code: "rejected", comment: "No receipt" },
  { position: 3, code: "approved" },
];

/** Mia's task to approve Sam's three expense lines; `hidden` names a line Mia cannot open. */
async function itemTask(orm: Orm, seed: TestSeed, { hidden }: { hidden?: number } = {}) {
  const participants = await approvalParticipants(orm, seed);
  const { request, lines } = await itemApprovalRequest(seed, participants.sam.id);
  const hiddenId = hidden === undefined ? null : lines[hidden]!.id;
  const titleById = new Map(lines.map(({ id, title }) => [id, title]));
  const flow = observeApprovals(orm, {
    readTaskApprovalRecords: (_ctx, recordType, ids) =>
      Promise.resolve(
        new Map(
          ids
            .filter((recordId) => recordId !== hiddenId)
            .map((recordId) => [
              recordId,
              {
                recordType,
                recordId,
                title: titleById.get(recordId) ?? null,
                descriptionMarkdown: "- Date: 17 Dec 2026",
                attachments: null,
                openPage: null,
                notes: recordId === lines[0]!.id ? ["Over the Meals limit"] : [],
              },
            ]),
        ),
      ),
  });
  await flow.transact((tx) => flow.approvals.trusted(tx).requestApproval(request));
  const [task] = (await flow.tasks.listMyTasks(participants.manager)).needsYou;
  return { ...participants, ...flow, lines, task: task! };
}
