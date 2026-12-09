import { sql } from "drizzle-orm";
import {
  customFieldsService,
  employeeServices,
  taskFieldsService,
  type TestSeed,
} from "@getbroccoli/api/testing";
import { ormOf, type Orm } from "@getbroccoli/sdk/db";
import { queryCounter } from "@getbroccoli/sdk/testing";

import {
  ADMIN,
  EXAMPLE_FIELDS,
  expect,
  expectBlockedBy,
  loadedExampleFields,
  signedIn,
  taskService,
  test,
} from "#test/support";

test("records a changed deal value and its trimmed reason in one task history line", async ({
  orm,
  seed,
}) => {
  const { ctx, id, service, customFields } = await openTask(orm, seed);

  const { task, historyLine } = await service.updateFields(ctx, {
    id,
    fields: [deal],
    changeReason: "  Signed  ",
  });

  expect(task.id).toBe(id);
  expect(historyLine).toMatchObject({
    recordType: "task",
    recordId: id,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    reason: "Signed",
    changes: [{ field: "fields.example.dealValue", oldValue: null, newValue: "12000" }],
  });
  const history = await taskService(orm).readTaskHistory(ctx, id, {});
  expect(history.edges.map(({ node }) => node.id)).toEqual([historyLine!.id]);
  expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
    { field: { id: deal.fieldId }, value: 12000 },
  ]);
});

test.for([
  { sent: "unchanged", field: { fieldId: "example.dealValue", valueJson: 12000 } },
  { sent: "omitted", field: { fieldId: "example.dealValue" } },
])(
  "preserves the value and history when the deal value is $sent",
  async ({ field }, { orm, seed }) => {
    const { ctx, id, service, customFields } = await openTask(orm, seed);
    const saved = await service.updateFields(ctx, { id, fields: [deal] });

    const { historyLine } = await service.updateFields(ctx, { id, fields: [field] });

    expect(historyLine).toBeNull();
    expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
      { value: 12000 },
    ]);
    const history = await taskService(orm).readTaskHistory(ctx, id, {});
    expect(history.edges.map(({ node }) => node.id)).toEqual([saved.historyLine!.id]);
  },
);

test("clears the deal value with null and records its former value", async ({ orm, seed }) => {
  const { ctx, id, service, customFields } = await openTask(orm, seed);
  await service.updateFields(ctx, { id, fields: [deal] });

  const { historyLine } = await service.updateFields(ctx, {
    id,
    fields: [{ fieldId: deal.fieldId, valueJson: null }],
  });

  expect(historyLine?.changes).toEqual([
    { field: "fields.example.dealValue", oldValue: "12000", newValue: null },
  ]);
  expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
    { value: null },
  ]);
});

test.for([
  {
    description: "a number sent as text",
    fields: [{ fieldId: "example.dealValue", valueJson: "twelve" }],
    invalidField: "example.dealValue",
    code: "invalid",
  },
  {
    description: "an Employee field",
    fields: [
      { fieldId: "example.dealValue", valueJson: 12000 },
      { fieldId: "example.quota", valueJson: 12 },
    ],
    invalidField: "example.quota",
    code: "unknown",
  },
])(
  "refuses $description without saving values or history",
  async ({ fields, invalidField, code }, { orm, seed }) => {
    const { ctx, id, service, customFields } = await openTask(orm, seed);

    await expect(service.updateFields(ctx, { id, fields })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: invalidField, code }],
    });

    expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
      { value: null },
    ]);
    expect((await taskService(orm).readTaskHistory(ctx, id, {})).edges).toEqual([]);
  },
);

test("hides deal values and refuses edits by the subject and unrelated admins and owners", async ({
  orm,
  seed,
}) => {
  const assignee = await seed.employee();
  const asker = await seed.employee();
  const subject = await seed.employee();
  const other = await seed.employee();
  const { id } = await seed.task({
    assigneeEmployeeId: assignee.id,
    askedByEmployeeId: asker.id,
    subjectEmployeeId: subject.id,
  });
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const customFields = await loadedExampleFields(orm);
  const service = taskFieldsService(orm, { customFields });
  const saved = await service.updateFields(ctx, { id, fields: [deal] });

  for (const outsider of [
    signedIn(orm, { employeeId: subject.id, profiles: ["EMPLOYEE"] }),
    signedIn(orm, { employeeId: other.id, profiles: ["ADMIN"] }),
    signedIn(orm, { employeeId: other.id, profiles: ["OWNER"] }),
  ]) {
    expect((await customFields.readValues(outsider, "task", [id])).get(id) ?? []).toEqual([]);
    await expect(
      service.updateFields(outsider, { id, fields: [{ fieldId: deal.fieldId, valueJson: 1 }] }),
    ).rejects.toMatchObject(notFound);
  }
  const askerCtx = signedIn(orm, { employeeId: asker.id, profiles: ["EMPLOYEE"] });
  expect((await customFields.readValues(askerCtx, "task", [id])).get(id)).toMatchObject([
    { value: 12000 },
  ]);
  const history = await taskService(orm).readTaskHistory(askerCtx, id, {});
  expect(history.edges.map(({ node }) => node.id)).toEqual([saved.historyLine!.id]);
});

test("returns not found for an unknown task", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const customFields = customFieldsService(orm, []);
  await customFields.load();
  const service = taskFieldsService(orm, { customFields });

  await expect(
    service.updateFields(ctx, { id: "00000000-0000-4000-8000-000000000001", fields: [deal] }),
  ).rejects.toMatchObject(notFound);
});

test.for([
  {
    status: "done" as const,
    closed: { doneAt: new Date("2026-01-15") },
    message: "This task is already done.",
  },
  {
    status: "cancelled" as const,
    closed: { cancelledAt: new Date("2026-01-15"), cancelReason: "Withdrawn" },
    message: "This task was cancelled.",
  },
])(
  "refuses an edit on a $status task without saving values or history",
  async ({ status, closed, message }, { orm, seed }) => {
    const assignee = await seed.employee();
    const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
    const { id } = await seed.task({ assigneeEmployeeId: assignee.id, status, ...closed });
    const customFields = await loadedExampleFields(orm);

    await expect(
      taskFieldsService(orm, { customFields }).updateFields(ctx, { id, fields: [deal] }),
    ).rejects.toMatchObject({ code: "CONFLICT", message });

    expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
      { value: null },
    ]);
    expect((await taskService(orm).readTaskHistory(ctx, id, {})).edges).toEqual([]);
  },
);

test("refuses a field edit that started while another transaction was marking the task done", async ({
  orm,
  seed,
  transact,
}) => {
  const { ctx, id, service, customFields } = await openTask(orm, seed);

  const { edit, done } = await transact(async (tx) => {
    const tasks = taskService(orm, { transact: (work) => work(tx) });
    const done = await tasks.markDone(ctx, id);
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const edit = Promise.allSettled([service.updateFields(ctx, { id, fields: [deal] })]);
    await expectBlockedBy(orm, rows[0]!.pid);
    return { edit, done };
  });

  expect(await edit).toMatchObject([
    { status: "rejected", reason: { code: "CONFLICT", message: "This task is already done." } },
  ]);
  const history = await taskService(orm).readTaskHistory(ctx, id, {});
  expect(history.edges.map(({ node }) => node)).toEqual([done.historyLine]);
  expect((await customFields.readValues(ctx, "task", [id])).get(id)).toMatchObject([
    { value: null },
  ]);
});

test("checks that the caller is the task's assignee or asker before locking it", async ({
  orm,
  seed,
  transact,
}) => {
  const { ctx, id, service } = await openTask(orm, seed);
  const outsider = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    profiles: ["EMPLOYEE"],
  });

  const edit = await transact(async (tx) => {
    await taskService(orm, { transact: (work) => work(tx) }).markDone(ctx, id);
    const waited = new Promise((resolve) => setTimeout(() => resolve("waited for the lock"), 2000));
    return Promise.race([
      service.updateFields(outsider, { id, fields: [deal] }).catch((error: unknown) => error),
      waited,
    ]);
  });

  expect(edit).toMatchObject(notFound);
});

test("reads three tasks' deal values in one query, as for one", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const counter = queryCounter(orm);
  const customFields = await loadedExampleFields(counter.orm);
  const service = taskFieldsService(orm, { customFields });
  const ids: string[] = [];
  for (const valueJson of [10, 20, 30]) {
    const { id } = await seed.task({ assigneeEmployeeId: assignee.id });
    await service.updateFields(ctx, { id, fields: [{ fieldId: deal.fieldId, valueJson }] });
    ids.push(id);
  }

  const one = await counter.count(() => customFields.readValues(ctx, "task", ids.slice(0, 1)));
  const three = await counter.count(() => customFields.readValues(ctx, "task", ids));

  expect(one.queries).toBe(1);
  expect(three.queries).toBe(one.queries);
  expect(one.result.get(ids[0]!)).toMatchObject([{ value: 10 }]);
  expect(ids.map((id) => three.result.get(id)?.[0]?.value)).toEqual([10, 20, 30]);
});

test("reads three tasks' person values with one values query and one people check, as for one", async ({
  orm,
  seed,
}) => {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const counter = queryCounter(orm);
  const fieldId = "example.reviewer";
  const customFields = await loadedExampleFields(counter.orm, [
    ...EXAMPLE_FIELDS,
    { id: fieldId, on: "Task", type: "person", label: "Reviewer", position: 20 },
  ]);
  const service = taskFieldsService(orm, { customFields });
  const reviewers = await seed.employees(3);
  const ids: string[] = [];
  for (const reviewer of reviewers) {
    const { id } = await seed.task({ assigneeEmployeeId: assignee.id });
    await service.updateFields(ctx, { id, fields: [{ fieldId, valueJson: reviewer.id }] });
    ids.push(id);
  }
  await employeeServices(orm, { customFields }).deleteEmployee(ADMIN, { id: reviewers[2]!.id });

  const one = await counter.count(() => customFields.readValues(ctx, "task", ids.slice(0, 1)));
  const three = await counter.count(() => customFields.readValues(ctx, "task", ids));

  expect(one.queries).toBe(2);
  expect(three.queries).toBe(one.queries);
  expect(
    ids.map((id) => three.result.get(id)?.find(({ field }) => field.id === fieldId)?.value),
  ).toEqual([reviewers[0]!.id, reviewers[1]!.id, null]);
});

test("refuses a sensitive Task declaration and names its field", async ({ orm }) => {
  await expect(
    loadedExampleFields(orm, [
      {
        id: "example.secretDeal",
        on: "Task",
        type: "number",
        label: "Secret deal",
        position: 10,
        sensitive: true,
      },
    ]),
  ).rejects.toThrow(/example\.secretDeal.*sensitive/);
});

test("returns no task fields when the declaring module is absent", async ({ orm, seed }) => {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const { id } = await seed.task({ assigneeEmployeeId: assignee.id });
  const customFields = customFieldsService(orm, []);
  await customFields.load();

  expect((await customFields.readValues(ctx, "task", [id])).get(id) ?? []).toEqual([]);
});

const deal = { fieldId: "example.dealValue", valueJson: 12000 };
const notFound = { code: "NOT_FOUND", message: "No task has this id." };

async function openTask(orm: Orm, seed: TestSeed) {
  const assignee = await seed.employee();
  const ctx = signedIn(orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
  const { id } = await seed.task({ assigneeEmployeeId: assignee.id });
  const customFields = await loadedExampleFields(orm);
  return { ctx, id, customFields, service: taskFieldsService(orm, { customFields }) };
}
