import { assert } from "vitest";
import { sql, type Orm } from "@getbroccoli/sdk/db";
import type { AssigneeRule } from "@getbroccoli/sdk/processes";

import {
  dispatch,
  expect,
  screenRunPerson,
  screenRunProcess,
  taskService,
  test,
  type TestSeed,
} from "#test/support";

test("starting on an assigned page stores visit one with the manager's task", async ({
  orm,
  seed,
}) => {
  const run = await firstPageProcess(orm, seed);
  const move = await run.start();
  expect(move).toEqual({
    screenRun: null,
    endedScreenRunId: expect.any(String) as unknown,
    nextTaskId: null,
  });
  const id = move.endedScreenRunId!;
  expect(await run.read(id)).toMatchObject({
    id,
    status: "in_progress",
    visits: [{ visit: 1, stepKey: "review", result: null }],
  });
  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toMatchObject([
    {
      type: "process_page_to_do",
      title: "Review",
      assigneeEmployeeId: run.manager.user!.employeeId,
    },
  ]);
  const { rows } = await orm.execute(sql`
    select visit, task_id from process_run_visits where run_id = ${id}
  `);
  expect(rows).toEqual([{ visit: 1, task_id: needsYou[0]!.id }]);
});

test("starting on the starter's own assigned page returns their new task id", async ({
  orm,
  seed,
}) => {
  const run = await firstPageProcess(orm, seed, { kind: "subject" });
  const move = await run.start();
  const { needsYou } = await run.tasks.listMyTasks(run.starter);
  expect(needsYou).toMatchObject([
    { type: "process_page_to_do", assigneeEmployeeId: run.starter.user!.employeeId },
  ]);
  expect(move).toEqual({
    screenRun: null,
    endedScreenRunId: expect.any(String) as unknown,
    nextTaskId: needsYou[0]!.id,
  });
});

test("another employee cannot resume or read the run or answer the manager's first visit", async ({
  orm,
  seed,
}) => {
  const run = await firstPageProcess(orm, seed);
  const other = await screenRunPerson(orm, seed, "other@example.com");
  const { endedScreenRunId: id } = await run.start();
  assert(typeof id === "string", "Starting the assigned page returns the stored run id");
  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toHaveLength(1);
  await expect(
    run.service.resumeScreenRun(other, { moduleId: "example", processKey: "dispatch", id }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such screen run.",
  });
  expect(await run.service.readManualProcessRun(other, id)).toBeNull();
  await expect(
    run.service.submitTaskPageResult(other, {
      taskId: needsYou[0]!.id,
      visit: 1,
      result: "continue",
      state: {},
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND", message: "No task has this id." });
  expect(await run.read(id)).toMatchObject({
    status: "in_progress",
    visits: [{ visit: 1, stepKey: "review", result: null }],
  });
});

test("the starter waits when resuming the first visit held by their manager", async ({
  orm,
  seed,
}) => {
  const run = await firstPageProcess(orm, seed);
  const { endedScreenRunId: id } = await run.start();
  assert(typeof id === "string", "Starting the assigned page returns the stored run id");
  expect(
    await run.service.resumeScreenRun(run.starter, {
      moduleId: "example",
      processKey: "dispatch",
      id,
    }),
  ).toEqual({
    screenRun: null,
    waiting: true,
    nextTaskId: null,
    endedScreenRunId: null,
  });
});

async function firstPageProcess(
  orm: Orm,
  seed: TestSeed,
  assignee: AssigneeRule = { kind: "subjects_manager" },
) {
  const starter = await screenRunPerson(orm, seed);
  const manager = await screenRunPerson(orm, seed, "manager@example.com");
  const subject = starter.user!.employeeId!;
  await seed.manager(subject, manager.user!.employeeId);
  const run = screenRunProcess(orm, starter, {
    processes: [
      {
        ...dispatch,
        subject: { recordType: "example" },
        steps: [
          { kind: "page", key: "review", page: "review", results: ["continue"], assignee },
          { kind: "page", key: "board", page: "board", after: ["review"], results: ["finish"] },
        ],
      },
    ],
  });
  return {
    starter,
    manager,
    service: run.service,
    tasks: taskService(orm),
    read: run.read,
    start: () => run.startMove(subject),
  };
}
