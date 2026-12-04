import { sql, type Orm } from "@broccoli/sdk/db";
import type { PublishedEvent } from "@broccoli/sdk/events";
import { z } from "zod";

import {
  expect,
  screenRunPerson,
  screenRunProcess,
  SYSTEM,
  taskService,
  test,
  testTransactor,
  type TestSeed,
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
      stateJson: { run: { subject: run.subject }, me: run.manager.user!.employeeId },
    },
  });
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

async function eventPageProcess(orm: Orm, seed: TestSeed) {
  const subject = (await seed.employee()).id;
  const manager = await screenRunPerson(orm, seed);
  const { service } = screenRunProcess(orm, manager, {
    processes: [
      {
        key: "review",
        trigger: { kind: "on_event", event: "example.happened" },
        subject: { recordType: "example" },
        steps: [
          {
            kind: "page",
            key: "review",
            page: "review",
            assignee: { kind: "record_employee", field: "manager" },
            results: ["done"],
          },
        ],
      },
    ],
    triggeringEvents: {
      "example.happened": {
        recordType: "example",
        recordIds: (payload: unknown) => [z.object({ id: z.string() }).parse(payload).id],
        payloadFor: (payload: unknown) => payload,
      },
    },
  });
  let sequence = 0;
  const event = (): PublishedEvent => ({
    id: `event-${++sequence}`,
    type: "example.happened",
    payload: { id: subject },
  });
  return {
    subject,
    manager,
    service,
    tasks: taskService(orm),
    event,
    publish: async () => {
      const published = event();
      await testTransactor(orm)((tx) => service.startRunsOnEvents(SYSTEM, tx, [published]));
      return published;
    },
    openVisits: async () =>
      (
        await orm.execute<{ id: string; visit: number; task_id: string }>(sql`
      select run_id as id, visit, task_id from process_run_visits where result is null order by visit
    `)
      ).rows,
  };
}
