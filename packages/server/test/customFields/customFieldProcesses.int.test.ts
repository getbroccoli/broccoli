import { sql } from "drizzle-orm";
import {
  employeeServices,
  employmentRepository,
  eventProcess,
  processService,
  seedProcess,
  taskFieldsService,
  transactWithProcesses,
} from "@broccoli/api/testing";
import { queryCounter } from "@broccoli/sdk/testing";
import { ormOf, type Orm } from "@broccoli/sdk/db";

import {
  ADMIN,
  SYSTEM,
  accountOwner,
  accountOwnerProcess,
  calendarDate,
  exampleProcessFields,
  EXAMPLE_FIELDS,
  expect,
  expectBlockedBy,
  notificationFlow,
  renewalTrigger,
  signedIn,
  taskService,
  test,
} from "#test/support";

test("starts a run once, thirty days before an employee's renewal date", async ({ orm, seed }) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const employees = employeeServices(orm, { customFields });
  const { key } = await seedProcess(orm, {
    key: "renewal",
    turnedOn: false,
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  });
  const processes = processService(orm, { today, recordTypes });
  await processes.turnOn(ADMIN, key);
  const due = await seed.employee();
  const later = await seed.employee();
  await seed.employee();
  await employees.updateEmployee(ADMIN, {
    id: due.id,
    fields: [{ fieldId: renewalTrigger.dateField, valueJson: "2027-01-02" }],
  });
  await employees.updateEmployee(ADMIN, {
    id: later.id,
    fields: [{ fieldId: renewalTrigger.dateField, valueJson: "2027-01-03" }],
  });

  expect(await processes.startDueRuns(SYSTEM, today())).toMatchObject({ runsStarted: 1 });
  expect(await processes.startDueRuns(SYSTEM, today())).toMatchObject({ runsStarted: 0 });
  expect(await processes.listRuns(ADMIN, key)).toMatchObject([
    { subjectEmployeeId: due.id, startDay: today(), startCause: "started_on_record_date" },
  ]);
});

test("skips a renewal moved out of the due window while the daily job is running", async ({
  orm,
  seed,
  transact,
}) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const { key } = await seedProcess(orm, {
    key: "renewal",
    turnedOn: false,
    definition: { ...eventProcess("employees.added"), trigger: renewalTrigger },
  });
  const processes = processService(orm, { today, recordTypes });
  await processes.turnOn(ADMIN, key);
  const employee = await seed.employee();
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: employee.id,
    fields: [{ fieldId: renewalTrigger.dateField, valueJson: "2027-01-02" }],
  });

  const { pass } = await transact(async (tx) => {
    await employmentRepository(tx).lockForWrites();
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const pass = processes.startDueRuns(SYSTEM, today());
    await expectBlockedBy(orm, rows[0]!.pid);
    await ormOf(tx).execute(sql`
      update employees set fields = fields || '{"example.renewalDate":"2027-01-03"}'::jsonb
      where id = ${employee.id}
    `);
    return { pass };
  });

  expect(await pass).toMatchObject({ runsStarted: 0 });
  expect(await processes.listRuns(ADMIN, key)).toEqual([]);
});

test("starts the built-in welcome on the start date alongside custom fields", async ({
  orm,
  seed,
}) => {
  const { recordTypes } = await exampleProcessFields(orm);
  const processes = processService(orm, { today, recordTypes });
  await processes.turnOn(ADMIN, "welcome_new_starter");
  const employee = await seed.employee({ startDate: today() });

  await processes.startDueRuns(SYSTEM, today());

  expect(await processes.listRuns(ADMIN, "welcome_new_starter")).toMatchObject([
    { subjectEmployeeId: employee.id, startDay: today() },
  ]);
});

test("assigns the first task to the employee in Account owner", async ({ orm, seed }) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const employee = await seed.employee();
  const owner = await seed.employee();
  await setAccountOwner(employeeServices(orm, { customFields }), employee.id, owner.id);
  const { key } = await seedProcess(orm, { key: "follow_up", definition: accountOwnerProcess() });

  const run = await processService(orm, { today, recordTypes }).startRun(ADMIN, {
    processKey: key,
    recordId: employee.id,
  });

  expect(
    await taskService(orm).readTask(employeeContext(orm, owner.id), run.steps[0]!.task!.id),
  ).toMatchObject({ assigneeEmployeeId: owner.id });
});

test("assigns the follow-up task to the employee in the source task's Reviewer field", async ({
  orm,
  seed,
}) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm, fieldsWithReviewer);
  const assignee = await seed.employee();
  const reviewer = await seed.employee();
  const source = await seed.task({
    assigneeEmployeeId: assignee.id,
    subjectEmployeeId: assignee.id,
  });
  await taskFieldsService(orm, { customFields }).updateFields(employeeContext(orm, assignee.id), {
    id: source.id,
    fields: [{ fieldId: reviewerField, valueJson: reviewer.id }],
  });
  const definition = eventProcess("tasks.task_created");
  definition.steps[0]!.task.assignee = { kind: "record_employee", field: reviewerField };
  const { key } = await seedProcess(orm, { key: "review", definition });

  const run = await processService(orm, { today, recordTypes }).startRun(ADMIN, {
    processKey: key,
    recordId: source.id,
  });

  const task = await taskService(orm).readTask(
    employeeContext(orm, reviewer.id),
    run.steps[0]!.task!.id,
  );
  expect(task.assigneeEmployeeId).toBe(reviewer.id);
});

test("assigns a later task to the Account owner when that step starts", async ({ orm, seed }) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const employees = employeeServices(orm, { customFields });
  const employee = await seed.employee();
  const original = await seed.employee();
  const replacement = await seed.employee();
  await setAccountOwner(employees, employee.id, original.id);
  const definition = accountOwnerProcess();
  const first = definition.steps[0]!;
  definition.steps.push({ ...first, key: "review", after: [first.key] });
  const { key } = await seedProcess(orm, { key: "follow_up", definition });
  const transact = transactWithProcesses(orm, { today, recordTypes });
  const processes = processService(orm, { today, recordTypes, transact });
  const tasks = taskService(orm, { transact });
  const started = await processes.startRun(ADMIN, { processKey: key, recordId: employee.id });

  await setAccountOwner(employees, employee.id, replacement.id);
  await tasks.markDone(employeeContext(orm, original.id), started.steps[0]!.task!.id);

  const run = await processes.readRun(ADMIN, started.run.id);
  const task = await tasks.readTask(employeeContext(orm, replacement.id), run.steps[1]!.task!.id);
  expect(task.assigneeEmployeeId).toBe(replacement.id);
});

test("assigns the next task to the manager when the Account owner is deleted during completion", async ({
  orm,
  seed,
  transact: write,
}) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const subject = await seed.employee();
  const manager = await seed.employee();
  const owner = await seed.employee();
  await seed.manager(subject.id, manager.id);
  await setAccountOwner(employeeServices(orm, { customFields }), subject.id, owner.id);
  const definition = eventProcess("employees.added");
  const first = definition.steps[0]!;
  definition.steps.push({
    ...first,
    key: "review",
    after: [first.key],
    task: { ...first.task, assignee: ownerOrManager },
  });
  const { key } = await seedProcess(orm, { key: "follow_up", definition });
  const transact = transactWithProcesses(orm, { today, recordTypes });
  const processes = processService(orm, { today, recordTypes, transact });
  const tasks = taskService(orm, { transact });
  const started = await processes.startRun(ADMIN, { processKey: key, recordId: subject.id });

  const { completion } = await write(async (tx) => {
    await employmentRepository(tx).lockForWrites();
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`
      delete from employees where id = ${owner.id} returning pg_backend_pid() as pid
    `);
    const completion = tasks.markDone(employeeContext(orm, subject.id), started.steps[0]!.task!.id);
    await expectBlockedBy(orm, rows[0]!.pid);
    return { completion };
  });
  await completion;

  const run = await processes.readRun(ADMIN, started.run.id);
  expect(run.steps[1]).toMatchObject({ key: "review", task: { assigneeEmployeeId: manager.id } });
});

test.for(["empty", "a deleted employee"])(
  "assigns the task to the fallback when Account owner is %s",
  async (owner, { orm, seed }) => {
    const { customFields, recordTypes } = await exampleProcessFields(orm);
    const employee = await seed.employee();
    const manager = await seed.employee();
    await seed.manager(employee.id, manager.id);
    if (owner === "a deleted employee") {
      const formerOwner = await seed.employee();
      const employees = employeeServices(orm, { customFields });
      await setAccountOwner(employees, employee.id, formerOwner.id);
      await employees.deleteEmployee(ADMIN, { id: formerOwner.id });
    }
    const definition = accountOwnerProcess();
    definition.steps[0]!.task.assignee = ownerOrManager;
    const { key } = await seedProcess(orm, { key: "follow_up", definition });

    const run = await processService(orm, { today, recordTypes }).startRun(ADMIN, {
      processKey: key,
      recordId: employee.id,
    });

    expect(
      await taskService(orm).readTask(employeeContext(orm, manager.id), run.steps[0]!.task!.id),
    ).toMatchObject({ assigneeEmployeeId: manager.id });
  },
);

test("emails the source task's Reviewer through the task-assigned template", async ({
  orm,
  seed,
}) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm, fieldsWithReviewer);
  const user = await seed.user({ email: "reviewer@example.com" });
  const reviewer = await seed.employee({ userId: user.id, email: user.email });
  const assignee = await seed.employee();
  const task = await seed.task({ assigneeEmployeeId: assignee.id, askedByEmployeeId: reviewer.id });
  await taskFieldsService(orm, { customFields }).updateFields(employeeContext(orm, assignee.id), {
    id: task.id,
    fields: [{ fieldId: reviewerField, valueJson: reviewer.id }],
  });
  const recipient = { kind: "record_employee", field: reviewerField };
  const params = { recipient, emailTemplateKey: "tasks.task_assigned" };
  const action = { name: "notifications.notify", params };
  const { key } = await seedProcess(orm, {
    key: "notify_reviewer",
    definition: {
      ...eventProcess("tasks.task_created"),
      steps: [{ key: "notify", kind: "action", action }],
    },
  });
  await seed.mailSettings();
  const flow = notificationFlow(orm, { today, recordTypes });

  await flow.processes.startRun(ADMIN, { processKey: key, recordId: task.id });
  await flow.deliver();

  expect(flow.mail.messages).toMatchObject([
    { to: reviewer.email, template: { name: "task_assigned" }, values: { taskId: task.id } },
  ]);
});

test("uses the same number of queries to start one or a hundred employee runs without custom fields", async ({
  orm,
  seed,
}) => {
  const counter = queryCounter(orm);
  const { recordTypes } = await exampleProcessFields(counter.orm);
  const employees = await seed.employees(101);
  const { key } = await seedProcess(orm, {
    key: "follow_up",
    definition: eventProcess("employees.added"),
  });
  const transact = transactWithProcesses(counter.orm, { today, recordTypes });
  const start = (ids: string[]) =>
    transact((tx) => {
      tx.publish("employees.added", { employeeIds: ids });
      return Promise.resolve();
    });

  const one = await counter.count(() => start([employees[0]!.id]));
  const hundred = await counter.count(() => start(employees.slice(1).map(({ id }) => id)));

  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
  expect(await processService(orm, { recordTypes }).listRuns(ADMIN, key)).toHaveLength(101);
});

const today = () => calendarDate("2026-12-03");

function employeeContext(orm: Orm, employeeId: string) {
  return signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] });
}

const ownerOrManager = { ...accountOwner, otherwise: { kind: "subjects_manager" } } as const;

function setAccountOwner(
  employees: ReturnType<typeof employeeServices>,
  id: string,
  ownerId: string,
) {
  return employees.updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: accountOwner.field, valueJson: ownerId }],
  });
}

const reviewerField = "example.reviewer";
const fieldsWithReviewer = [
  ...EXAMPLE_FIELDS,
  { id: reviewerField, on: "Task", type: "person", label: "Reviewer", position: 20 } as const,
];
