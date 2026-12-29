import { assert } from "vitest";
import { ormOf, sql, type Orm } from "@getbroccoli/sdk/db";

import {
  checkManualProcesses,
  createBeforeCommitBus,
  createCommitFieldSave,
  createEventBus,
  createLogger,
  createManualProcessService,
  createPeopleAdapter,
  employeeRecordType,
  employeesHandle,
  expect,
  exampleModule,
  exampleProcessActions,
  lockWait,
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
  const originalVisit = await openReviewVisit(orm, example.taskId);
  expect(originalVisit).toHaveLength(1);
  const saved = await finishReviewDuringReassignment(orm, example, () =>
    example.giveResult(3, "save", { form: { assignee: next.id } }),
  );
  expect(saved.screenRun?.page.stepKey).toBe("board");
  const replacementId = await expectItemReassigned(orm, example.itemId, next.id);
  expect(replacementId).not.toBe(example.taskId);
  expect(await openReviewVisit(orm, replacementId)).toEqual(originalVisit);
  expect(
    await example.service.readTaskPage(example.asAssignee(next.id), replacementId),
  ).toMatchObject({
    task: { id: replacementId },
    process: { id: "acme.example/review-item" },
    page: {
      visit: 1,
      stepKey: "review",
      stateJson: { run: { subject: example.itemId }, me: next.id },
    },
  });
});

test("a generic field reassignment that loses a deadlock to the assignee's answer commits after it", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  const reassigner = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      {
        key: "item.update.all",
        object: "acme.example.item",
        actions: ["update"],
        scope: "all",
        fields: ["assignee"],
      },
      { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
    ],
  });
  const wait = lockWait(orm);
  let attempts = 0;
  subscribeProcesses(example, async (tx, events) => {
    if (!events.some(reassignsItem) || (attempts += 1) > 1) return;
    await wait.hold(tx);
    // Have the save's backend detect the cycle, so Postgres rolls the save back and not the answer.
    await ormOf(tx).execute(sql`set local deadlock_timeout = '1ms'`);
  });
  let answer: Promise<unknown> | undefined;
  const commitFieldSave = createCommitFieldSave({
    registry: {},
    saveField: (ctx, tx, change) => example.records.saveField(ctx, tx, change),
    // The save's second attempt could otherwise lock the item again before the answer does.
    transact: (work) => Promise.allSettled([answer]).then(() => example.transact(work)),
    logger: createLogger("silent"),
  });
  const change = { recordId: example.itemId, field: "assignee", value: next.id };
  const save = commitFieldSave(reassigner, { recordType: "acme.example.Item", ...change });
  const results = await wait.during(save, () => (answer = answerReview(example, "finished")));
  for (const result of results) if (result.status === "rejected") throw result.reason;
  const [item] = await itemRepository(orm).findByIds([example.itemId]);
  expect(item).toMatchObject({ assigneeId: next.id, status: "done" });
  expect(attempts).toBe(2);
});

test("reassignment after an assignee's pending problem answer gives the new assignee one review task", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  const wait = lockWait(orm);
  subscribeProcesses(example, async (tx, events) => {
    if (events.some((e) => e.type === "tasks.task_status_changed" && e.payload.to === "done"))
      await wait.hold(tx);
  });
  const results = await wait.during(answerReview(example, "problem"), () =>
    example.giveResult(3, "save", { form: { assignee: next.id } }),
  );
  const runs = await orm.execute(
    sql`select status from process_runs where record_id = ${example.itemId} and start_cause = 'started_on_event' order by status`,
  );
  const tasks = await reviewTasks(orm, example.itemId);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  expect.soft(tasks.rows.map((row) => row.assignee_employee_id)).toEqual([next.id]);
  expect(runs.rows).toEqual([{ status: "finished" }, { status: "in_progress" }]);
});

test("reassignment updates the open review run's subject employee", async ({ orm, seed }) => {
  const example = await openReassignment(orm, seed);
  const next = await seed.employee();
  subscribeProcesses(example);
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
  subscribeProcesses(example);
  const wait = lockWait(orm);
  const reset = transact(async (tx) => {
    // modules/clearWorkspace.ts locks processes, then tasks, then employments.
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
  const [item] = await itemRepository(orm).findByIds([example.itemId]);
  expect(item).toMatchObject({ assigneeId: next.id });
  const tasks = await reviewTasks(orm, example.itemId);
  expect(tasks.rows.map(({ assignee_employee_id }) => assignee_employee_id)).toEqual([next.id]);
});

test("two assignee changes in one transaction leave one review task for the final assignee", async ({
  orm,
  seed,
}) => {
  const example = await openReassignment(orm, seed);
  const first = await seed.employee();
  const last = await seed.employee();
  subscribeProcesses(example);
  await example.transact(async (tx) => {
    for (const assignee of [first, last]) {
      await itemRepository(tx).setAssignee(example.itemId, assignee.id);
      tx.publish("acme.example.item_updated", { itemId: example.itemId, fields: ["assignee"] });
    }
  });
  const runs = await orm.execute(
    sql`select id from process_runs where record_id = ${example.itemId} and start_cause = 'started_on_event' and status = 'in_progress'`,
  );
  const tasks = await reviewTasks(orm, example.itemId);
  expect(runs.rows).toHaveLength(1);
  expect(tasks.rows).toMatchObject([{ assignee_employee_id: last.id }]);
  const visits = await orm.execute(
    sql`select task_id from process_run_visits where run_id = ${runs.rows[0]!.id} and result is null`,
  );
  expect(visits.rows).toEqual([{ task_id: tasks.rows[0]!.id }]);
});

async function finishReviewDuringReassignment<A>(
  orm: Orm,
  example: OpenedReassignment,
  reassign: () => Promise<A>,
): Promise<A> {
  const wait = lockWait(orm);
  subscribeProcesses(example, async (tx, events) => {
    // Finished waits for the review process row before it can mark the original task done.
    if (events.some(reassignsItem)) await wait.hold(tx);
  });
  const [saved, answered] = await wait.during(reassign(), () => answerReview(example, "finished"));
  if (saved.status === "rejected") throw saved.reason;
  assert(answered.status === "rejected");
  expect(answered.reason).toMatchObject({
    code: "CONFLICT",
    message: "This page has already been answered.",
  });
  return saved.value;
}

function answerReview({ service, assignee, taskId }: OpenedReassignment, result: string) {
  return service.submitTaskPageResult(assignee, { taskId, visit: 1, result, state: {} });
}

function reassignsItem(event: Parameters<CommitHandler>[1][number]) {
  return event.type === "acme.example.item_updated" && event.payload.fields.includes("assignee");
}

async function expectItemReassigned(orm: Orm, itemId: string, assigneeId: string) {
  const [item] = await itemRepository(orm).findByIds([itemId]);
  expect(item).toMatchObject({ assigneeId, status: "planned" });
  const open = await reviewTasks(orm, itemId);
  expect(open.rows.map(({ assignee_employee_id }) => assignee_employee_id)).toEqual([assigneeId]);
  return open.rows[0]!.id;
}

async function openReviewVisit(orm: Orm, taskId: string) {
  const { rows } = await orm.execute(sql`
    select run_id, visit from process_run_visits where task_id = ${taskId} and result is null
  `);
  return rows;
}

function reviewTasks(orm: Orm, itemId: string) {
  return orm.execute<{ id: string; assignee_employee_id: string }>(sql`
    select id, assignee_employee_id from tasks where record_type = 'acme.example.Item' and record_id = ${itemId}
      and type = 'process_page_to_do' and status = 'to_do'
  `);
}

function subscribeProcesses(example: OpenedReassignment, before?: CommitHandler) {
  example.beforeCommit.subscribe(async (tx, events) => {
    if (before) await before(tx, events);
    await example.service.refuseDonePageTasks(tx, events);
    await example.service.startRunsOnEvents(SYSTEM, tx, events);
  });
}

type OpenedReassignment = Awaited<ReturnType<typeof openReassignment>>;
type CommitHandler = Parameters<OpenedReassignment["beforeCommit"]["subscribe"]>[0];

async function openReassignment(orm: Orm, seed: TestSeed) {
  const logger = createLogger("silent");
  const beforeCommit = createBeforeCommitBus();
  const transact = transactor(orm, createEventBus(logger), beforeCommit);
  const employees = employeesHandle(orm);
  const example = exampleModule.create({ orm, employees, records: recordsHandle(orm) });
  const recordTypes = { ...example.recordTypes, employee: employeeRecordType(orm) };
  const records = recordsHandle(orm, recordTypes);
  const actions = exampleProcessActions(orm, example);
  const tasks = taskService(orm, { transact });
  const service = createManualProcessService({
    orm,
    transact,
    logger,
    tasks,
    employees,
    people: createPeopleAdapter({ employees }),
    actions,
    triggeringEvents: example.triggeringEvents,
    processes: checkManualProcesses(
      [{ ...example, id: exampleModule.id, dependsOn: exampleModule.dependsOn }],
      actions,
      example.triggeringEvents,
    ),
    recordTypes: () => recordTypes,
  });
  const employee = await seed.employee();
  const asAssignee = (employeeId: string) =>
    signedIn(orm, { employeeId, grants: example.permissions.grants!.EMPLOYEE! });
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
    records,
    itemId,
    assignee,
    asAssignee,
    taskId: task.id,
    giveResult,
  };
}
