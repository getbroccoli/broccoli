import {
  employeeServices,
  eventProcess,
  processService,
  seedProcess,
  transactWithProcesses,
} from "@broccoli/api/testing";
import { queryCounter } from "@broccoli/sdk/testing";
import type { Orm } from "@broccoli/sdk/db";

import {
  ADMIN,
  SYSTEM,
  accountOwner,
  accountOwnerProcess,
  calendarDate,
  exampleProcessFields,
  expect,
  notificationFlow,
  notifyAccountOwner,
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
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: employee.id,
    fields: [{ fieldId: accountOwner.field, valueJson: owner.id }],
  });
  const { key } = await seedProcess(orm, { key: "follow_up", definition: accountOwnerProcess() });

  const run = await processService(orm, { today, recordTypes }).startRun(ADMIN, {
    processKey: key,
    recordId: employee.id,
  });

  expect(
    await taskService(orm).readTask(employeeContext(orm, owner.id), run.steps[0]!.task!.id),
  ).toMatchObject({ assigneeEmployeeId: owner.id });
});

test("assigns a later task to the Account owner when that step starts", async ({ orm, seed }) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const employees = employeeServices(orm, { customFields });
  const employee = await seed.employee();
  const original = await seed.employee();
  const replacement = await seed.employee();
  await employees.updateEmployee(ADMIN, {
    id: employee.id,
    fields: [{ fieldId: accountOwner.field, valueJson: original.id }],
  });
  const definition = accountOwnerProcess();
  const first = definition.steps[0]!;
  definition.steps.push({ ...first, key: "review", after: [first.key] });
  const { key } = await seedProcess(orm, { key: "follow_up", definition });
  const transact = transactWithProcesses(orm, { today, recordTypes });
  const processes = processService(orm, { today, recordTypes, transact });
  const tasks = taskService(orm, { transact });
  const started = await processes.startRun(ADMIN, { processKey: key, recordId: employee.id });

  await employees.updateEmployee(ADMIN, {
    id: employee.id,
    fields: [{ fieldId: accountOwner.field, valueJson: replacement.id }],
  });
  await tasks.markDone(employeeContext(orm, original.id), started.steps[0]!.task!.id);

  const run = await processes.readRun(ADMIN, started.run.id);
  const task = await tasks.readTask(employeeContext(orm, replacement.id), run.steps[1]!.task!.id);
  expect(task.assigneeEmployeeId).toBe(replacement.id);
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
      await employees.updateEmployee(ADMIN, {
        id: employee.id,
        fields: [{ fieldId: accountOwner.field, valueJson: formerOwner.id }],
      });
      await employees.deleteEmployee(ADMIN, { id: formerOwner.id });
    }
    const definition = accountOwnerProcess();
    definition.steps[0]!.task.assignee = {
      ...accountOwner,
      otherwise: { kind: "subjects_manager" },
    };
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

test("queues the notify step for the employee in Account owner", async ({ orm, seed }) => {
  const { customFields, recordTypes } = await exampleProcessFields(orm);
  const employee = await seed.employee();
  const owner = await seed.employee();
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: employee.id,
    fields: [{ fieldId: accountOwner.field, valueJson: owner.id }],
  });
  const { key } = await seedProcess(orm, {
    key: "notify_owner",
    definition: { ...eventProcess("employees.added"), steps: [notifyAccountOwner] },
  });
  const flow = notificationFlow(orm, { today, recordTypes });

  await flow.processes.startRun(ADMIN, { processKey: key, recordId: employee.id });

  expect(flow.queuedJobs).toMatchObject([
    {
      name: "notifications.send",
      payload: {
        recipient: { employeeId: owner.id },
        record: { recordType: "employee", recordId: employee.id },
      },
    },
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
