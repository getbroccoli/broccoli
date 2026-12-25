import { approvalParticipants, observeApprovals, type TestSeed } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import { onTestFinished, vi } from "vitest";
import { approvalRequest, expect, pendingRequest, signedIn, test } from "#test/support";

test("the holder can approve their time off task with its decision token", async ({
  orm,
  seed,
}) => {
  const { tasks, managerAgent, task, requests, requester, request } = await pendingRequest(
    orm,
    seed,
  );
  const {
    task: checkedTask,
    token,
    expiresAt,
  } = await tasks.issueDecisionToken(managerAgent, task.id);

  const { task: done } = await tasks.markDone(managerAgent, task.id, {
    result: approved,
    decisionToken: token,
  });

  expect(checkedTask).toEqual(task);
  expect(expiresAt).toEqual(new Date("2026-11-26T13:00:00Z"));
  expect(done).toMatchObject({ status: "done", result: approved });
  expect((await requests.readStatuses(requester, [request.id])).get(request.id)).toMatchObject({
    status: "approved",
  });
});

test("an expired card refuses an invalid rejection with the expired wording and leaves the task open", async ({
  orm,
  seed,
}) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  const { tasks, managerAgent, task } = await builtInChoiceApproval(orm, seed);
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);
  vi.setSystemTime(new Date("2026-12-01T13:00:01Z"));

  await expect(
    tasks.markDone(managerAgent, task.id, {
      result: { code: "rejected", comment: null },
      decisionToken: token,
    }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "This card has expired. Ask your agent to show it again.",
  });
  expect(await tasks.readTask(managerAgent, task.id)).toMatchObject({
    status: "to_do",
    result: null,
  });
});

test("an invalid rejection with a fresh card token leaves the token usable", async ({
  orm,
  seed,
}) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  const { tasks, managerAgent, task } = await builtInChoiceApproval(orm, seed);
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);

  await expect(
    tasks.markDone(managerAgent, task.id, {
      result: { code: "rejected", comment: null },
      decisionToken: token,
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "result.comment", code: "required" }],
  });
  expect(await tasks.readTask(managerAgent, task.id)).toMatchObject({
    status: "to_do",
    result: null,
  });

  const { task: done } = await tasks.markDone(managerAgent, task.id, {
    result: { code: "approved", comment: null },
    decisionToken: token,
  });

  expect(done).toMatchObject({ status: "done", result: { code: "approved", comment: null } });
});

test("an agent decides its person's task without a card", async ({ orm, seed }) => {
  const { tasks, managerAgent, task, requests, requester, request } = await pendingRequest(
    orm,
    seed,
  );

  await tasks.markDone(managerAgent, task.id, { result: approved });

  expect((await requests.readStatuses(requester, [request.id])).get(request.id)).toMatchObject({
    status: "approved",
  });
});

test("a read-only agent cannot decide its person's task", async ({ orm, seed }) => {
  const { tasks, managerId, task } = await pendingRequest(orm, seed);
  const readOnly = signedIn(orm, {
    employeeId: managerId,
    profiles: ["EMPLOYEE"],
    agentConnection: { id: "rachel-agent", scopes: ["broccoli:read"] },
  });

  await expect(tasks.markDone(readOnly, task.id, { result: approved })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("an agent of someone who doesn't hold the task cannot decide it", async ({ orm, seed }) => {
  const { tasks, manager, requesterAgent, task } = await pendingRequest(orm, seed);

  await expect(tasks.markDone(requesterAgent, task.id, { result: approved })).rejects.toMatchObject(
    { code: expect.stringMatching(/FORBIDDEN|NOT_FOUND/) as string },
  );
  expect(await tasks.readTask(manager, task.id)).toMatchObject({ status: "to_do" });
});

test("a used decision token cannot finish another open task of the same holder", async ({
  orm,
  seed,
}) => {
  const { tasks, managerAgent, managerId, task } = await pendingRequest(orm, seed);
  const second = await seed.task({ assigneeEmployeeId: managerId, resultForm: task.resultForm });
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);
  const decision = { decisionToken: token, result: approved };
  await tasks.markDone(managerAgent, task.id, decision);

  await expect(tasks.markDone(managerAgent, second.id, decision)).rejects.toMatchObject(
    invalidToken,
  );
  expect(await tasks.readTask(managerAgent, second.id)).toMatchObject({
    status: "to_do",
    result: null,
  });
});

test("another connection of the same person cannot use the token", async ({ orm, seed }) => {
  const { tasks, managerAgent, managerId, task } = await pendingRequest(orm, seed);
  const otherAgent = signedIn(orm, {
    employeeId: managerId,
    profiles: ["EMPLOYEE"],
    agentConnection: { id: "rachel-other-agent", scopes: ["broccoli:read", "broccoli:write"] },
  });
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);

  await expect(
    tasks.markDone(otherAgent, task.id, { result: approved, decisionToken: token }),
  ).rejects.toMatchObject(invalidToken);
});

test("a decision token expires after one hour", async ({ orm, seed }) => {
  const { tasks, managerAgent, task } = await pendingRequest(orm, seed);
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);
  vi.setSystemTime(new Date("2026-11-26T13:00:01Z"));

  await expect(
    tasks.markDone(managerAgent, task.id, { result: approved, decisionToken: token }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "This card has expired. Ask your agent to show it again.",
  });
});

test("a read-only agent cannot get a decision token", async ({ orm, seed }) => {
  const { tasks, managerId, task } = await pendingRequest(orm, seed);
  const readOnly = signedIn(orm, {
    employeeId: managerId,
    profiles: ["EMPLOYEE"],
    agentConnection: { id: "rachel-agent", scopes: ["broccoli:read"] },
  });

  await expect(tasks.issueDecisionToken(readOnly, task.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
});

test("a read-only agent cannot use a token issued while its connection had write access", async ({
  orm,
  seed,
}) => {
  const { tasks, managerId, managerAgent, task } = await pendingRequest(orm, seed);
  const { token } = await tasks.issueDecisionToken(managerAgent, task.id);
  const readOnly = signedIn(orm, {
    employeeId: managerId,
    profiles: ["EMPLOYEE"],
    agentConnection: { id: "rachel-agent", scopes: ["broccoli:read"] },
  });

  await expect(
    tasks.markDone(readOnly, task.id, { result: approved, decisionToken: token }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Allow your agent to change things in Broccoli first.",
  });
  expect(await tasks.readTask(readOnly, task.id)).toMatchObject({ status: "to_do", result: null });
});

test("a browser cannot get a decision token", async ({ orm, seed }) => {
  const { tasks, manager, task } = await pendingRequest(orm, seed);

  await expect(tasks.issueDecisionToken(manager, task.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only a connected agent shows a decision card.",
  });
});

test("the person who asked cannot get a decision token for their manager's task", async ({
  orm,
  seed,
}) => {
  const { tasks, requesterAgent, task } = await pendingRequest(orm, seed);

  await expect(tasks.issueDecisionToken(requesterAgent, task.id)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the person who holds this task decides it.",
  });
});

const approved = { code: "approved", comment: null };
const invalidToken = {
  code: "FORBIDDEN",
  message:
    "This card can't decide this task. Ask your agent to show it again, or open the task in Broccoli.",
};

/** The built-in manager approval's choice task, with the manager's writable agent. */
async function builtInChoiceApproval(orm: Orm, seed: TestSeed) {
  const { sam, mia } = await approvalParticipants(orm, seed);
  const flow = observeApprovals(orm);
  await flow.transact((tx) => flow.approvals.trusted(tx).requestApproval(approvalRequest(sam.id)));
  const managerAgent = signedIn(orm, {
    employeeId: mia.id,
    profiles: ["EMPLOYEE"],
    agentConnection: { id: "mia-agent", scopes: ["broccoli:read", "broccoli:write"] },
  });
  const [task] = (await flow.tasks.listMyTasks(managerAgent)).needsYou;
  return { tasks: flow.tasks, managerAgent, task: task! };
}
