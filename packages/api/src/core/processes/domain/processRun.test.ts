import { expect, test } from "vitest";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";

import { taskStep } from "#test/support";

import { resolveAssignee } from "./assigneeRule";
import { ProcessRun, type RunStatus, type RunStep } from "./processRun";
import { startReadySteps } from "./stepProgress";

test.for([
  { field: "is set", owner: "account-owner", expected: "account-owner" },
  { field: "is empty", owner: null, expected: "manager" },
])("resolves the task assignee when Account owner $field", ({ owner, expected }) => {
  const assignee = resolveAssignee(
    {
      kind: "record_employee",
      field: "example.accountOwner",
      otherwise: { kind: "subjects_manager" },
    },
    {
      subject: "subject",
      subjects_manager: "manager",
      workspace_owner: null,
      record_employee: { "example.accountOwner": owner },
    },
  );

  expect(assignee).toEqual({ employeeId: expected, note: null });
});

test("finishes after the last task completes and its remaining branch is not reached", () => {
  const run = runIn("in_progress", [step("answer"), step("follow_up", "step_waiting_to_start")]);
  const now = new Date("2026-11-09T12:00:00Z");
  const completed = run.completeTasks(
    new Map([["task-answer", { code: "yes", comment: null }]]),
    now,
    true,
  );
  const decided = startReadySteps(
    [taskStep("answer"), taskStep("follow_up", [{ step: "answer", when: { result: "no" } }])],
    completed.steps,
    () => null,
    now,
  );

  const finished = completed.withDecidedSteps(decided.progress, now);

  expect(finished).toMatchObject({ status: "finished", finishedAt: now });
  expect(finished.steps).toMatchObject([
    { stepKey: "answer", status: "step_completed", result: { code: "yes", comment: null } },
    { stepKey: "follow_up", status: "step_not_reached", taskId: null, finishedAt: now },
  ]);
});

test("completing the only awaiting task keeps a run with a waiting step in progress", () => {
  const run = runIn("in_progress", [step("handbook"), step("equipment", "step_waiting_to_start")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const completed = run.completeTasks(doneWithoutResults("task-handbook"), now, true);

  expect(completed).toMatchObject({ status: "in_progress", finishedAt: null });
  expect(completed.steps).toEqual([
    { ...run.steps[0], status: "step_completed", finishedAt: now },
    run.steps[1],
  ]);
});

test("cancelling a run cancels its waiting steps", () => {
  const run = runIn("in_progress", [step("handbook"), step("equipment", "step_waiting_to_start")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const cancelled = run.cancel({
    cause: "cancelled_because_subject_was_removed",
    reason: "The person this process is about was removed from Broccoli.",
    byEmployeeId: null,
    now,
  });

  expect(cancelled.status).toBe("cancelled");
  expect(cancelled.steps[1]).toEqual({
    ...run.steps[1],
    status: "step_cancelled",
    taskId: null,
    finishedAt: now,
  });
});

test("completes one task while another keeps the run in progress", () => {
  const run = runIn("in_progress", [step("handbook"), step("equipment")]);
  const original = structuredClone({ ...run });
  const now = new Date("2026-11-09T12:00:00Z");

  const completed = run.completeTasks(doneWithoutResults("task-handbook"), now, true);

  expect(completed).toBeInstanceOf(ProcessRun);
  expect(completed).not.toBe(run);
  expect(completed).toMatchObject({ status: "in_progress", finishedAt: null });
  expect(completed.steps).toEqual([
    { ...original.steps[0], status: "step_completed", finishedAt: now },
    original.steps[1],
  ]);
  expect(run).toEqual(original);
});

test("finishes the run when its last task completes", () => {
  const run = runIn("in_progress", [step("handbook", "step_completed"), step("equipment")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const finished = run.completeTasks(doneWithoutResults("task-equipment"), now, true);

  expect(finished).toMatchObject({ status: "finished", finishedAt: now });
  expect(finished.steps).toEqual([
    run.steps[0],
    { ...run.steps[1], status: "step_completed", finishedAt: now },
  ]);
});

test("counts a skipped step as done when finishing the run", () => {
  const run = runIn("in_progress", [step("handbook", "step_skipped"), step("equipment")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const finished = run.completeTasks(doneWithoutResults("task-equipment"), now, true);

  expect(finished).toMatchObject({ status: "finished", finishedAt: now });
  expect(finished.steps[0]).toEqual(run.steps[0]);
});

test("completes a task but keeps a run that cannot go on in progress", () => {
  const run = runIn("in_progress", [step("handbook")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const completed = run.completeTasks(doneWithoutResults("task-handbook"), now, false);

  expect(completed).toMatchObject({ status: "in_progress", finishedAt: null });
  expect(completed.steps).toEqual([{ ...run.steps[0], status: "step_completed", finishedAt: now }]);
});

test("completes all matching tasks together", () => {
  const run = runIn("in_progress", [step("handbook"), step("equipment")]);
  const now = new Date("2026-11-09T12:00:00Z");

  const done = doneWithoutResults("task-handbook", "task-equipment");

  const finished = run.completeTasks(done, now, true);

  expect(finished).toMatchObject({ status: "finished", finishedAt: now });
  expect(finished.steps).toEqual([
    { ...run.steps[0], status: "step_completed", finishedAt: now },
    { ...run.steps[1], status: "step_completed", finishedAt: now },
  ]);
});

test("leaves steps not awaiting tasks unchanged when their tasks complete", () => {
  const run = runIn("in_progress", [
    step("handbook", "step_completed"),
    step("equipment", "step_skipped"),
    step("introduction", "step_cancelled"),
    step("training"),
  ]);
  const original = structuredClone({ ...run });

  const done = doneWithoutResults("task-handbook", "task-introduction", "unrelated-task");

  const completed = run.completeTasks(done, new Date("2026-11-09T12:00:00Z"), true);

  expect(completed.steps).toEqual(original.steps);
  expect(completed.status).toBe("in_progress");
  expect(run).toEqual(original);
});

test("refuses to complete tasks of a cancelled run", () => {
  const run = runIn("cancelled", [step("handbook", "step_cancelled")]);

  expect(() =>
    run.completeTasks(doneWithoutResults("task-handbook"), new Date("2026-11-09T12:00:00Z"), true),
  ).toThrowError(
    expect.objectContaining({ code: "CONFLICT", message: "This process was cancelled." }),
  );
});

test("reports a removed subject before a missing step task", () => {
  const run = runIn("in_progress", [{ ...step("handbook"), taskId: null }]);

  expect(run.removal(false)).toEqual({
    cause: "cancelled_because_subject_was_removed",
    stepKey: null,
  });
});

test("reports an awaiting step whose task is gone", () => {
  const run = runIn("in_progress", [step("handbook"), { ...step("equipment"), taskId: null }]);

  expect(run.removal(true)).toEqual({
    cause: "cancelled_because_step_assignee_was_removed",
    stepKey: "equipment",
  });
});

test("does not cancel for a completed step whose task is gone", () => {
  const run = runIn("in_progress", [
    { ...step("handbook", "step_completed"), taskId: null },
    step("equipment"),
  ]);

  expect(run.removal(true)).toBeNull();
});

test.each(["finished", "cancelled"] as const)("does not report removal for a %s run", (status) => {
  const run = runIn(status, [
    {
      ...step("handbook", status === "finished" ? "step_completed" : "step_cancelled"),
      taskId: null,
    },
  ]);

  expect(run.removal(false)).toBeNull();
});

test("cancels awaiting steps and keeps completed and skipped steps", () => {
  const run = runIn("in_progress", [
    step("handbook"),
    step("equipment", "step_completed"),
    step("introduction", "step_skipped"),
    { ...step("training"), taskId: null },
  ]);
  const original = structuredClone({ ...run });
  const now = new Date("2026-11-09T12:00:00Z");

  const cancelled = run.cancel({
    cause: "cancelled_because_subject_was_removed",
    reason: "The person this process is about was removed from Broccoli.",
    byEmployeeId: "employee-admin",
    now,
  });

  expect(cancelled).toBeInstanceOf(ProcessRun);
  expect(cancelled).not.toBe(run);
  expect(cancelled).toMatchObject({
    status: "cancelled",
    finishedAt: null,
    cancelledAt: now,
    cancelledByEmployeeId: "employee-admin",
    cancelCause: "cancelled_because_subject_was_removed",
    cancelReason: "The person this process is about was removed from Broccoli.",
  });
  expect(cancelled.steps).toEqual([
    { ...original.steps[0], status: "step_cancelled", finishedAt: now },
    original.steps[1],
    original.steps[2],
    { ...original.steps[3], status: "step_cancelled", finishedAt: now },
  ]);
  expect(run).toEqual(original);
});

test.each(["finished", "cancelled"] as const)("refuses to cancel a %s run", (status) => {
  const run = runIn(status, []);

  expect(() =>
    run.cancel({
      cause: "cancelled_because_subject_was_removed",
      reason: "The person this process is about was removed from Broccoli.",
      byEmployeeId: null,
      now: new Date("2026-11-09T12:00:00Z"),
    }),
  ).toThrowError(
    expect.objectContaining({
      code: "CONFLICT",
      message: "Only a run in progress can be cancelled.",
    }),
  );
});

test("lists only the tasks of awaiting steps that still have a task", () => {
  const run = runIn("in_progress", [
    step("handbook"),
    step("equipment", "step_completed"),
    step("introduction", "step_skipped"),
    step("training", "step_cancelled"),
    { ...step("access"), taskId: null },
    step("welcome"),
  ]);

  expect(run.openTaskIds()).toEqual(["task-handbook", "task-welcome"]);
});

function runIn(status: RunStatus, steps: readonly RunStep[]): ProcessRun {
  const createdAt = new Date("2026-11-01T12:00:00Z");
  const closedAt = new Date("2026-11-08T12:00:00Z");
  return ProcessRun.restore(
    {
      id: "run-onboarding",
      processId: "process-onboarding",
      processVersionId: "version-onboarding",
      recordType: "employee",
      recordId: "employee-subject",
      subjectEmployeeId: "employee-subject",
      startCause: "started_by_admin",
      startedByEmployeeId: "employee-admin",
      triggerDate: null,
      startKey: null,
      triggerEvent: null,
      startDay: parseCalendarDate("2026-11-01")!,
      status,
      finishedAt: status === "finished" ? closedAt : null,
      cancelledAt: status === "cancelled" ? closedAt : null,
      cancelledByEmployeeId: null,
      cancelCause: status === "cancelled" ? "cancelled_because_subject_was_removed" : null,
      cancelReason:
        status === "cancelled"
          ? "The person this process is about was removed from Broccoli."
          : null,
      createdAt,
      updatedAt: createdAt,
    },
    steps,
  );
}

function step(
  stepKey: string,
  status: RunStep["status"] = "step_awaiting_task_completion",
): RunStep {
  return {
    runId: "run-onboarding",
    stepKey,
    status,
    taskId:
      status === "step_skipped" ||
      status === "step_waiting_to_start" ||
      status === "step_not_reached"
        ? null
        : `task-${stepKey}`,
    assigneeNote: null,
    skipReason: status === "step_skipped" ? "no_assignee_for_step" : null,
    finishedAt:
      status === "step_awaiting_task_completion" || status === "step_waiting_to_start"
        ? null
        : new Date("2026-11-08T12:00:00Z"),
    result: null,
  };
}

function doneWithoutResults(...taskIds: string[]) {
  return new Map(taskIds.map((taskId) => [taskId, null]));
}
