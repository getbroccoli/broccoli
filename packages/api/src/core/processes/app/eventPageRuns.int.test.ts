import { sql } from "@getbroccoli/sdk/db";

import {
  expect,
  screenRunPerson,
  ADMIN,
  employeeServices,
  assignedPageProcess,
  eventPageProcess,
  lockWait,
  SYSTEM,
  test,
} from "#test/support";
import { processRepository } from "../db";

test("a matching event opens visit one on its record for the employee in that record's field", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  const event = await run.publish();
  const visits = await run.openVisits();
  expect(visits).toHaveLength(1);
  const { id, task_id } = visits[0]!;
  expect(await processRepository(orm).findRun(id)).toMatchObject({
    startCause: "started_on_event",
    triggerEvent: event,
    recordType: "example",
    recordId: run.subject,
    subjectEmployeeId: run.subject,
    status: "in_progress",
  });
  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toMatchObject([
    {
      id: task_id,
      type: "process_page_to_do",
      title: "Review",
      assigneeEmployeeId: run.manager.user!.employeeId,
      record: { recordType: "example", recordId: run.subject },
    },
  ]);
  expect(await run.service.readTaskPage(run.manager, task_id)).toMatchObject({
    page: {
      visit: 1,
      stepKey: "review",
      stateJson: { run: { subject: null }, me: run.manager.user!.employeeId },
    },
  });
});

test("an event process that opens on an action step runs it and finishes the run", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed, "action only");

  await run.publish();

  expect(run.actionRuns).toMatchObject([{ recordType: "example", recordId: run.subject }]);
  expect(await processRepository(orm).findRun(run.actionRuns[0]!.id)).toMatchObject({
    status: "finished",
  });
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
});

test("an action step that leads to a page gives that page to its assignee as visit two", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed, "action then page");
  await seed.manager(run.subject, run.manager.user!.employeeId);

  await run.publish();

  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toMatchObject([{ assigneeEmployeeId: run.manager.user!.employeeId }]);
  expect(await run.service.readTaskPage(run.manager, needsYou[0]!.id)).toMatchObject({
    page: { visit: 2, stepKey: "review" },
  });
});

test("a second event keeps the task of the page after the action", async ({ orm, seed }) => {
  const run = await eventPageProcess(orm, seed, "action then page");
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const { needsYou } = await run.tasks.listMyTasks(run.manager);
  expect(needsYou).toHaveLength(1);
  expect(run.actionRuns).toHaveLength(1);

  await run.publish();

  expect((await orm.execute(sql`select id, status from tasks`)).rows).toEqual([
    { id: needsYou[0]!.id, status: "to_do" },
  ]);
  expect(run.actionRuns).toHaveLength(1);
});

test("an event with no assignee creates neither a run nor a task", async ({ orm, seed }) => {
  const run = await eventPageProcess(orm, seed);
  await run.publish();
  expect((await orm.execute(sql`select id from process_runs`)).rows).toEqual([]);
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
});

test("a second event for the same assignee keeps the same task and visit", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const before = await run.openVisits();
  expect(before).toHaveLength(1);
  await run.publish();
  expect(await run.openVisits()).toEqual(before);
  expect((await orm.execute(sql`select id,status from tasks`)).rows).toEqual([
    { id: before[0]!.task_id, status: "to_do" },
  ]);
});

test("a different assignee gets a new task on the same visit and the old task is cancelled", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const old = (await run.openVisits())[0]!;
  const next = await screenRunPerson(orm, seed, "next@example.com");
  await seed.manager(run.subject, next.user!.employeeId);

  await run.publish();
  const { needsYou } = await run.tasks.listMyTasks(next);
  expect(needsYou).toHaveLength(1);
  expect(needsYou[0]!.id).not.toBe(old.task_id);
  expect(await run.openVisits()).toEqual([{ ...old, task_id: needsYou[0]!.id }]);
  expect(await run.tasks.readTask(run.manager, old.task_id)).toMatchObject({ status: "cancelled" });
  expect(await run.service.readTaskPage(run.manager, old.task_id)).toBeNull();
});

test("removing the assignee cancels their task and the in-progress run", async ({ orm, seed }) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const old = (await run.openVisits())[0]!;
  await seed.manager(run.subject, null);
  await run.publish();
  expect(await run.tasks.readTask(run.manager, old.task_id)).toMatchObject({ status: "cancelled" });
  expect(await processRepository(orm).findRun(old.id)).toMatchObject({
    status: "cancelled",
    cancelCause: "cancelled_because_step_assignee_was_removed",
  });
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([{ id: old.task_id }]);
});

test("rolling back the event's transaction also removes its new run and task", async ({
  orm,
  seed,
  transact,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await expect(
    transact(async (tx) => {
      await run.service.startRunsOnEvents(SYSTEM, tx, [run.event()]);
      throw new Error("Discard the event");
    }),
  ).rejects.toThrow("Discard the event");
  expect((await orm.execute(sql`select id from process_runs`)).rows).toEqual([]);
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
});

test("starting event runs requires the system caller", async ({ orm, seed, transact }) => {
  const run = await eventPageProcess(orm, seed);
  await expect(
    transact((tx) => run.service.startRunsOnEvents(run.manager, tx, [run.event()])),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("concurrent first events commit one run and one task for the record", async ({
  orm,
  seed,
  transact,
}) => {
  const run = await eventPageProcess(orm, seed);
  await run.publish(); // Retain the definition before either event finds an assignee.
  await seed.manager(run.subject, run.manager.user!.employeeId);
  const wait = lockWait(orm);
  const first = transact(async (tx) => {
    await run.service.startRunsOnEvents(SYSTEM, tx, [run.event()]);
    await wait.hold(tx);
  });
  const results = await wait.during(first, run.publish);
  const runs = await orm.execute(sql`select status, record_id from process_runs`);
  const tasks = await orm.execute(sql`select status, assignee_employee_id from tasks`);
  expect(runs.rows).toEqual([{ status: "in_progress", record_id: run.subject }]);
  expect(tasks.rows).toEqual([
    { status: "to_do", assignee_employee_id: run.manager.user!.employeeId },
  ]);
  for (const result of results) if (result.status === "rejected") throw result.reason;
});

test("a later event replaces a deleted holder's task on the same visit", async ({ orm, seed }) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const [visit] = await run.openVisits();
  await employeeServices(orm).deleteEmployee(ADMIN, { id: run.manager.user!.employeeId! });
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
  const next = await screenRunPerson(orm, seed, "next@example.com");
  await seed.manager(run.subject, next.user!.employeeId);
  await run.publish();
  const { needsYou } = await run.tasks.listMyTasks(next);
  expect(needsYou).toMatchObject([{ status: "to_do" }]);
  expect(await run.openVisits()).toEqual([{ ...visit, task_id: needsYou[0]!.id }]);
  expect(await processRepository(orm).findRun(visit!.id)).toMatchObject({ status: "in_progress" });
});

test("the idle check cancels a manual run after its task holder is deleted", async ({
  orm,
  seed,
}) => {
  let now = new Date("2026-12-01T10:00:00Z");
  const run = await assignedPageProcess(orm, seed, { now: () => now });
  const { id } = await run.handOff();
  await employeeServices(orm).deleteEmployee(ADMIN, { id: run.manager.user!.employeeId! });
  expect((await orm.execute(sql`select id from tasks`)).rows).toEqual([]);
  now = new Date("2026-12-03T10:00:00Z");
  await run.service.cancelIdleRuns(SYSTEM);
  expect(await run.read(id)).toMatchObject({ status: "cancelled" });
});

test("an action after a task answer receives the event that started the run", async ({
  orm,
  seed,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  const event = await run.publish();
  const [visit] = await run.openVisits();
  await run.service.submitTaskPageResult(run.manager, {
    taskId: visit!.task_id,
    visit: 1,
    result: "done",
    state: {},
  });
  expect(run.actionRuns).toMatchObject([{ triggerEvent: event }]);
});

test("an event after a declaration change replaces the old run and task with the new version", async ({
  orm,
  seed,
  transact,
}) => {
  const run = await eventPageProcess(orm, seed);
  await seed.manager(run.subject, run.manager.user!.employeeId);
  await run.publish();
  const [visit] = await run.openVisits();
  const runs = processRepository(orm);
  const old = await runs.findRun(visit!.id);
  const next = await screenRunPerson(orm, seed, "next@example.com");
  await seed.manager(run.subject, next.user!.employeeId);
  const revised = run.build(["done", "skip"]);
  await transact((tx) => revised.service.startRunsOnEvents(SYSTEM, tx, [run.event()]));

  expect.soft(await runs.findRun(visit!.id)).toMatchObject({
    status: "cancelled",
    cancelCause: "cancelled_because_process_changed",
    cancelReason: "The process changed.",
  });
  expect(await run.tasks.readTask(run.manager, visit!.task_id)).toMatchObject({
    status: "cancelled",
  });
  const active = await orm.execute<{
    id: string;
    version: string;
  }>(sql`select id, process_version_id as version from process_runs
    where record_id = ${run.subject} and status = 'in_progress'`);
  expect(active.rows).toHaveLength(1);
  expect.soft(active.rows[0]!.id).not.toBe(visit!.id);
  expect.soft(active.rows[0]!.version).not.toBe(old!.processVersionId);
  const { needsYou } = await run.tasks.listMyTasks(next);
  expect(needsYou).toMatchObject([{ status: "to_do" }]);
  expect(await run.openVisits()).toContainEqual({
    id: active.rows[0]!.id,
    visit: 1,
    task_id: needsYou[0]!.id,
  });
  expect(await revised.service.readTaskPage(next, needsYou[0]!.id)).toMatchObject({
    page: { stepKey: "review", visit: 1 },
  });
});
