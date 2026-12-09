import { sql } from "@getbroccoli/sdk/db";

import {
  assignedPageProcess,
  dispatch,
  screenRunPerson,
  screenRunProcess,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  SYSTEM,
  test,
} from "#test/support";
import { processRepository } from "../db";

test("the first hand-off stores every visit and links the open page to the manager's task", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  const id = await run.openReview();
  expect(await processRepository(orm).findRun(id)).toBeNull();

  expect(await run.answer(id, 2, "send")).toEqual({
    screenRun: null,
    endedScreenRunId: id,
    nextTaskId: null,
  });
  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toMatchObject([
    {
      type: "process_page_to_do",
      title: "Jobs today",
      assigneeEmployeeId: run.manager.user!.employeeId,
      record: { recordType: "example", recordId: run.subject },
    },
  ]);
  expect(await run.read(id)).toMatchObject({
    status: "in_progress",
    visits: [
      { visit: 1, stepKey: "pick", result: "open", values: { person: run.subject } },
      { visit: 2, stepKey: "review", result: "send", values: {} },
      { visit: 3, stepKey: "approve", result: null, values: {} },
    ],
  });
  expect(
    (
      await orm.execute(
        sql`select visit, task_id from process_run_visits where run_id = ${id} order by visit`,
      )
    ).rows,
  ).toEqual([
    { visit: 1, task_id: null },
    { visit: 2, task_id: null },
    { visit: 3, task_id: needsYou[0]!.id },
  ]);
});

test("rolls back the intervening action when nobody can take the page and allows a retry", async ({
  orm,
  seed,
}) => {
  const run = await assignedPageProcess(orm, seed);
  await seed.manager(run.subject, null);
  const id = await run.openReview();
  await expect(run.answer(id, 2, "save")).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Nobody can take the next step.",
  });
  expect((await orm.execute(sql`select id from process_runs`)).rows).toEqual([]);
  expect((await orm.execute(sql`select visit from process_run_visits`)).rows).toEqual([]);
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
  expect((await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual([]);

  await seed.manager(run.subject, run.manager.user!.employeeId);
  expect(await run.answer(id, 2, "save")).toMatchObject({
    screenRun: null,
    endedScreenRunId: id,
    nextTaskId: null,
  });
  expect((await run.read(id))?.visits).toMatchObject([
    { stepKey: "pick" },
    { stepKey: "review" },
    { stepKey: "note" },
    { stepKey: "approve", result: null },
  ]);
  expect((await run.tasks.listMyTasks(run.manager)).needsYou).toHaveLength(1);
});

test("returns the task id when handing a screen to the starter", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed, { assignee: { kind: "subject" } });
  const id = await run.openReview();
  const result = await run.answer(id, 2, "send");
  const { needsYou } = await run.tasks.listMyTasks(run.starter);
  expect(needsYou).toHaveLength(1);
  expect(result).toEqual({ screenRun: null, endedScreenRunId: id, nextTaskId: needsYou[0]!.id });
});

test("competing hand-offs leave a single task for the manager", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed);
  const id = await run.openReview();
  const results = await Promise.allSettled([run.answer(id, 2, "send"), run.answer(id, 2, "send")]);
  expect(results).toEqual(
    expect.arrayContaining([
      { status: "fulfilled", value: { screenRun: null, endedScreenRunId: id, nextTaskId: null } },
      { status: "rejected", reason: expect.objectContaining({ code: "CONFLICT" }) as unknown },
    ]),
  );
  expect((await orm.execute(sql`select id from tasks`)).rows).toHaveLength(1);
});

test("closing the starter's screen leaves a handed-off run in progress", async ({ orm, seed }) => {
  const run = await assignedPageProcess(orm, seed);
  const { id } = await run.handOff();
  await expect(run.service.closeScreenRun(run.starter, id)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await run.read(id)).toMatchObject({ status: "in_progress" });
});

test("the idle check leaves a two-day-old run with an open task in progress", async ({
  orm,
  seed,
}) => {
  let now = new Date("2026-12-01T10:00:00Z");
  const run = await assignedPageProcess(orm, seed, {
    assignee: { kind: "subject" },
    now: () => now,
  });
  const { id, taskId } = await run.handOff();
  now = new Date("2026-12-03T10:00:00Z");
  expect(await run.service.cancelIdleRuns(SYSTEM)).toBe(0);
  expect(await run.read(id)).toMatchObject({ status: "in_progress" });
  expect(await run.tasks.readTask(run.starter, taskId)).toMatchObject({ status: "to_do" });
});

test("a hand-off refuses a selection the starter cannot read even when no action uses it", async ({
  orm,
  seed,
}) => {
  const starter = await screenRunPerson(orm, seed);
  const holder = await seed.employee();
  const subject = starter.user!.employeeId!;
  await seed.manager(subject, holder.id);
  const run = screenRunProcess(orm, starter, {
    processes: [
      {
        ...dispatch,
        subject: { recordType: "example" },
        steps: [
          {
            kind: "page",
            key: "pick",
            page: "board",
            values: { person: "/picked" },
            results: ["send"],
          },
          {
            kind: "page",
            key: "review",
            page: "review",
            after: ["pick"],
            assignee: { kind: "subjects_manager" },
            results: ["finish"],
          },
        ],
      },
    ],
  });
  const { id } = await run.start(subject);
  await expect.soft(run.answer(id, 1, "send", { picked: holder.id })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "A value is not an id of its record type.",
  });
  expect(await run.read(id)).toBeNull();
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
});
