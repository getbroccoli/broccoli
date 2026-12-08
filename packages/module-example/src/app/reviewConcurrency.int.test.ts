import { assert } from "vitest";
import { ApplicationError } from "@broccoli/sdk";
import { todayInLondon } from "@broccoli/sdk/dates";
import { ormOf, sql, type Orm } from "@broccoli/sdk/db";
import type { RecordType } from "@broccoli/sdk/records";
import { PERMISSION_PROFILES } from "@broccoli/sdk/security";

import {
  checkManualProcesses,
  createBeforeCommitBus,
  createEventBus,
  createLogger,
  createManualProcessService,
  createNotificationPeopleAdapter,
  createPeopleAdapter,
  createRecordPortService,
  employeeRecordType,
  employeesHandle,
  expect,
  exampleModule,
  lockWait,
  moduleEmailTemplates,
  notificationFlow,
  recordsHandle,
  seedItem,
  signedIn,
  SYSTEM,
  taskService,
  test,
  transactor,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("reassigning an item commits when its assignee finishes the review at the same time", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  const openVisit = async (taskId: string) => {
    const { rows } = await orm.execute(sql`
      select run_id, visit from process_run_visits where task_id = ${taskId} and result is null
    `);
    return rows;
  };
  const originalVisit = await openVisit(example.taskId);
  expect(originalVisit).toHaveLength(1);
  const wait = lockWait(orm);
  example.beforeCommit.subscribe(async (tx, events) => {
    if (
      events.some(
        (e) => e.type === "acme.example.item_updated" && e.payload.fields.includes("assignee"),
      )
    ) {
      // Finished waits for the review process row before it can mark the original task done.
      await wait.hold(tx);
    }
    await example.service.refuseDonePageTasks(tx, events);
    await example.service.startRunsOnEvents(SYSTEM, tx, events);
  });

  const [saved, answered] = await wait.during(
    example.giveResult(3, "save", { form: { assignee: next.id } }),
    () =>
      example.service.submitTaskPageResult(example.assignee, {
        taskId: example.taskId,
        visit: 1,
        result: "finished",
        state: {},
      }),
  );

  if (saved.status === "rejected") throw saved.reason;
  expect(saved.value.screenRun?.page.stepKey).toBe("board");
  assert(answered.status === "rejected");
  expect(answered.reason).toBeInstanceOf(ApplicationError);
  expect(answered.reason).toMatchObject({
    code: "CONFLICT",
    message: "This page has already been answered.",
  });
  expect(await itemRepository(orm).findByIds([example.itemId])).toMatchObject([
    { assigneeId: next.id, status: "planned" },
  ]);
  const open = await orm.execute<{ id: string; assignee_employee_id: string }>(sql`
    select id, assignee_employee_id from tasks where record_type = 'acme.example.Item' and record_id = ${example.itemId}
      and type = 'process_page_to_do' and status = 'to_do'
  `);
  expect(open.rows.map((task) => task.assignee_employee_id)).toEqual([next.id]);
  const replacementId = open.rows[0]!.id;
  expect(replacementId).not.toBe(example.taskId);
  expect(await openVisit(replacementId)).toEqual(originalVisit);
  expect(
    await example.service.readTaskPage(example.asAssignee(next.id), replacementId),
  ).toMatchObject({
    taskId: replacementId,
    process: { id: "acme.example/review-item" },
    page: {
      visit: 1,
      stepKey: "review",
      stateJson: { run: { subject: example.itemId }, me: next.id },
    },
  });
});

test("reassignment after an assignee's pending problem answer gives the new assignee one review task", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  const wait = lockWait(orm);
  example.beforeCommit.subscribe(async (tx, events) => {
    if (
      events.some(
        (event) => event.type === "tasks.task_status_changed" && event.payload.to === "done",
      )
    ) {
      await wait.hold(tx);
    }
    await example.service.refuseDonePageTasks(tx, events);
    await example.service.startRunsOnEvents(SYSTEM, tx, events);
  });
  const results = await wait.during(
    example.service.submitTaskPageResult(example.assignee, {
      taskId: example.taskId,
      visit: 1,
      result: "problem",
      state: {},
    }),
    () => example.giveResult(3, "save", { form: { assignee: next.id } }),
  );
  const runs = await orm.execute(
    sql`select status from process_runs where record_id = ${example.itemId} and start_cause = 'started_on_event' order by status`,
  );
  const tasks = await orm.execute(
    sql`select assignee_employee_id from tasks where record_id = ${example.itemId} and type = 'process_page_to_do' and status = 'to_do'`,
  );
  for (const result of results) if (result.status === "rejected") throw result.reason;
  expect.soft(tasks.rows).toEqual([{ assignee_employee_id: next.id }]);
  expect(runs.rows).toEqual([{ status: "finished" }, { status: "in_progress" }]);
});

test("reassignment updates the open review run's subject employee", async ({ orm, seed }) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  example.beforeCommit.subscribe((tx, events) =>
    example.service.startRunsOnEvents(SYSTEM, tx, events),
  );
  await example.giveResult(3, "save", { form: { assignee: next.id } });
  const runs =
    await orm.execute(sql`select r.subject_employee_id, t.assignee_employee_id from process_runs r
    join process_run_visits v on v.run_id = r.id join tasks t on t.id = v.task_id
    where r.record_id = ${example.itemId} and r.status = 'in_progress' and t.status = 'to_do'`);
  expect(runs.rows).toEqual([{ subject_employee_id: next.id, assignee_employee_id: next.id }]);
});

test("Items reassigns the review task while a workspace reset takes its locks", async ({
  orm,
  seed,
  transact,
}) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  example.beforeCommit.subscribe((tx, events) =>
    example.service.startRunsOnEvents(SYSTEM, tx, events),
  );
  const wait = lockWait(orm);
  const reset = transact(async (tx) => {
    // deleteAllEmployees in modules/index.ts locks processes, then tasks, then employments.
    const db = ormOf(tx);
    await db.execute(sql`select id from processes order by id for no key update`);
    await db.execute(sql`select id from tasks order by id for update`);
    await db.execute(sql`set local deadlock_timeout = '1ms'`);
    await wait.hold(tx);
    await db.execute(sql`lock table employments in share row exclusive mode`);
  });
  const results = await wait.during(reset, () =>
    example.giveResult(3, "save", { form: { assignee: next.id } }),
  );
  for (const result of results) if (result.status === "rejected") throw result.reason;
  expect(await itemRepository(orm).findByIds([example.itemId])).toMatchObject([
    { assigneeId: next.id },
  ]);
  const tasks = await orm.execute(
    sql`select assignee_employee_id from tasks where record_id = ${example.itemId} and type = 'process_page_to_do' and status = 'to_do'`,
  );
  expect(tasks.rows).toEqual([{ assignee_employee_id: next.id }]);
});

test("two assignee changes in one transaction leave one review task for the final assignee", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const first = await seed.employee();
  const last = await seed.employee();
  example.beforeCommit.subscribe((tx, events) =>
    example.service.startRunsOnEvents(SYSTEM, tx, events),
  );
  await example.transact(async (tx) => {
    for (const assignee of [first, last]) {
      await itemRepository(tx).setAssignee(example.itemId, assignee.id);
      tx.publish("acme.example.item_updated", { itemId: example.itemId, fields: ["assignee"] });
    }
  });
  const runs = await orm.execute(
    sql`select id from process_runs where record_id = ${example.itemId} and start_cause = 'started_on_event' and status = 'in_progress'`,
  );
  const tasks = await orm.execute(
    sql`select id, assignee_employee_id from tasks where record_id = ${example.itemId} and type = 'process_page_to_do' and status = 'to_do'`,
  );
  expect(runs.rows).toHaveLength(1);
  expect(tasks.rows).toMatchObject([{ assignee_employee_id: last.id }]);
  expect(
    (
      await orm.execute(
        sql`select task_id from process_run_visits where run_id = ${runs.rows[0]!.id} and result is null`,
      )
    ).rows,
  ).toEqual([{ task_id: tasks.rows[0]!.id }]);
});

async function openReassignment(orm: Orm, seed: TestSeed) {
  const logger = createLogger("silent");
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const employees = employeesHandle(orm);
  const example = exampleModule.create({ orm, employees, records: recordsHandle(orm) });
  const recordTypes = { ...example.recordTypes, employee: employeeRecordType(orm) };
  const people = createNotificationPeopleAdapter({ orm, profiles: PERMISSION_PROFILES });
  const ports = createRecordPortService(recordTypes);
  const emailTemplates = moduleEmailTemplates(
    [{ id: exampleModule.id, emailTemplates: example.emailTemplates }],
    {
      readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
      isReadable: async (ctx, recordType, recordId) =>
        (await ports.readRecordsByIds(ctx, recordType as RecordType, [recordId])).length > 0,
    },
  );
  const actions = {
    ...example.processActions,
    ...notificationFlow(orm, { today: todayInLondon, recordTypes, emailTemplates }).notifications
      .actions,
  };
  const { triggeringEvents } = example;
  const tasks = taskService(orm, { transact });
  const service = createManualProcessService({
    orm,
    transact,
    logger,
    tasks,
    employees,
    people: createPeopleAdapter({ employees }),
    actions,
    triggeringEvents,
    processes: checkManualProcesses(
      [{ ...example, id: exampleModule.id, dependsOn: exampleModule.dependsOn }],
      actions,
      triggeringEvents,
    ),
    recordTypes: () => recordTypes,
  });
  const employee = await seed.employee();
  const asAssignee = (employeeId: string) =>
    signedIn(orm, {
      employeeId,
      grants: example.permissions.grants!.EMPLOYEE!,
    });
  const assignee = asAssignee(employee.id);
  const coordinator = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: example.permissions.profiles!.find(({ key }) => key === "acme.example.COORDINATOR")!
      .grants,
  });
  const itemId = await seedItem(orm, { reference: "I-1", assigneeId: employee.id });
  await transact((tx) =>
    service.startRunsOnEvents(SYSTEM, tx, [
      {
        id: "initial-assignment",
        type: "acme.example.item_updated",
        payload: { itemId, fields: ["assignee"] },
      },
    ]),
  );
  const [task] = (await tasks.listMyTasks(assignee)).needsYou;
  assert.exists(task);
  const { screenRun } = await service.startScreenRun(coordinator, {
    moduleId: exampleModule.id,
    processKey: "items",
    recordId: null,
  });
  assert.exists(screenRun);
  const giveResult = (visit: number, result: string, state: unknown) =>
    service.submitScreenRunResult(coordinator, { screenRunId: screenRun.id, visit, result, state });
  await giveResult(1, "open", { selected: { itemId } });
  await giveResult(2, "reassign", {});
  return {
    service,
    beforeCommit,
    transact,
    itemId,
    assignee,
    asAssignee,
    taskId: task.id,
    giveResult,
  };
}
