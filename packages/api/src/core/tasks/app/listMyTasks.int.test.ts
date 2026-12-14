import { afterEach, beforeEach, vi } from "vitest";

import { calendarDate, EMPLOYEE, expect, signedIn, taskService, test } from "#test/support";

test("groups held tasks by status", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: assignee.id, askedByEmployeeId: asker.id };
  const toDo = await seed.task(people);
  const done = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-11-08T12:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  const cancelled = await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-11-07T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  expect(await taskService(orm).listMyTasks(ctx)).toEqual({
    needsYou: [toDo],
    waitingOnOthers: [],
    resolvedRecently: [done, cancelled],
  });
});

test("shows the asker's open tasks under waiting on others", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const ctx = signedIn(orm, { employeeId: asker.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: assignee.id, askedByEmployeeId: asker.id };
  const toDo = await seed.task(people);
  const done = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-11-08T12:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  const cancelled = await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-11-07T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  expect(await taskService(orm).listMyTasks(ctx)).toEqual({
    needsYou: [],
    waitingOnOthers: [toDo],
    resolvedRecently: [done, cancelled],
  });
});

test("lists a task once when the caller holds it and asked for it", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: employee.id, askedByEmployeeId: employee.id };
  const toDo = await seed.task(people);
  const done = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-11-08T12:00:00Z"),
    doneByEmployeeId: employee.id,
  });
  const cancelled = await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-11-07T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  expect(await taskService(orm).listMyTasks(ctx)).toEqual({
    needsYou: [toDo],
    waitingOnOthers: [],
    resolvedRecently: [done, cancelled],
  });
});

test("orders tasks needing the caller by due date then oldest first with undated tasks last", async ({
  orm,
  seed,
}) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: assignee.id, askedByEmployeeId: asker.id };
  const undated = await seed.task(people);
  const later = await seed.task({ ...people, dueDate: calendarDate("2026-11-12") });
  const earlier = await seed.task({ ...people, dueDate: calendarDate("2026-11-10") });
  const sameDate = await seed.task({ ...people, dueDate: calendarDate("2026-11-10") });
  const newerUndated = await seed.task(people);

  const tasks = await taskService(orm).listMyTasks(ctx);

  expect(tasks.needsYou.map(({ id }) => id)).toEqual([
    earlier.id,
    sameDate.id,
    later.id,
    undated.id,
    newerUndated.id,
  ]);
});

test("orders tasks asked of others oldest first and excludes held tasks", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const other = await seed.employee();
  const ctx = signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] });
  const asked = await seed.task({
    assigneeEmployeeId: other.id,
    askedByEmployeeId: employee.id,
    dueDate: calendarDate("2026-11-12"),
  });
  await seed.task({
    assigneeEmployeeId: employee.id,
    askedByEmployeeId: other.id,
    dueDate: calendarDate("2026-11-10"),
  });
  const newerAsked = await seed.task({
    assigneeEmployeeId: other.id,
    askedByEmployeeId: employee.id,
    dueDate: calendarDate("2026-11-09"),
  });

  const tasks = await taskService(orm).listMyTasks(ctx);

  expect(tasks.waitingOnOthers.map(({ id }) => id)).toEqual([asked.id, newerAsked.id]);
});

test("orders resolved tasks by their closing time newest first", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: assignee.id, askedByEmployeeId: asker.id };
  const newest = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-11-09T11:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  const oldest = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-10-30T12:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  const middle = await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-11-05T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  const tasks = await taskService(orm).listMyTasks(ctx);

  expect(tasks.resolvedRecently.map(({ id }) => id)).toEqual([newest.id, middle.id, oldest.id]);
});

test("keeps tasks closed within fourteen days and excludes tasks closed fifteen days ago", async ({
  orm,
  seed,
}) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const people = { assigneeEmployeeId: assignee.id, askedByEmployeeId: asker.id };
  const done = await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-10-26T12:00:01Z"),
    doneByEmployeeId: assignee.id,
  });
  const cancelled = await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-10-26T12:00:02Z"),
    cancelReason: "No longer needed",
  });
  await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-10-25T12:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-10-25T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  const tasks = await taskService(orm).listMyTasks(ctx);

  expect(tasks.resolvedRecently.map(({ id }) => id)).toEqual([cancelled.id, done.id]);
});

test("leaves out tasks on record types that are not composed", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const visible = await seed.task({
    assigneeEmployeeId: assignee.id,
    record: { recordType: "employee", recordId: assignee.id },
  });
  await seed.task({
    assigneeEmployeeId: assignee.id,
    record: { recordType: "example", recordId: "example-1" },
  });
  const service = taskService(orm, { isRecordTypeComposed: (type) => type === "employee" });

  const tasks = await service.listMyTasks(ctx);

  expect(tasks.needsYou).toEqual([visible]);
});

test("returns empty groups for a caller without an employee", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  await seed.task({
    type: "process_step_to_do",
    assigneeEmployeeId: assignee.id,
  });

  expect(await taskService(orm).listMyTasks(EMPLOYEE)).toEqual({
    needsYou: [],
    waitingOnOthers: [],
    resolvedRecently: [],
  });
});

test("hides tasks from the person they are about", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const about = await seed.employee();
  const ctx = signedIn(orm, { employeeId: about.id, profiles: ["OWNER"] });
  const people = {
    assigneeEmployeeId: assignee.id,
    askedByEmployeeId: asker.id,
    subjectEmployeeId: about.id,
  };
  await seed.task(people);
  await seed.task({
    ...people,
    status: "done",
    doneAt: new Date("2026-11-08T12:00:00Z"),
    doneByEmployeeId: assignee.id,
  });
  await seed.task({
    ...people,
    status: "cancelled",
    cancelledAt: new Date("2026-11-08T12:00:00Z"),
    cancelReason: "No longer needed",
  });

  expect(await taskService(orm).listMyTasks(ctx)).toEqual({
    needsYou: [],
    waitingOnOthers: [],
    resolvedRecently: [],
  });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});
