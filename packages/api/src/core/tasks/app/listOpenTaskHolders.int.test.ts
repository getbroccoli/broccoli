import { employeeRecordType, expect, signedIn, taskService, test } from "#test/support";

test("says who holds the open task on each record, the first asked when there are several", async ({
  orm,
  seed,
}) => {
  const caller = await seed.employee();
  const quiet = await seed.employee();
  const first = await seed.employee();
  const second = await seed.employee();
  const record = { recordType: "employee", recordId: caller.id };
  const asked = await seed.task({ assigneeEmployeeId: first.id, record });
  await seed.task({ assigneeEmployeeId: second.id, record });
  await seed.task({
    assigneeEmployeeId: first.id,
    record: { recordType: "employee", recordId: quiet.id },
    status: "done",
    doneAt: new Date("2026-11-08T12:00:00Z"),
    doneByEmployeeId: first.id,
  });
  const ctx = signedIn(orm, { employeeId: caller.id, profiles: ["OWNER"] });

  const holders = await tasksOnEmployees(orm).listOpenTaskHolders(ctx, "employee", [
    caller.id,
    quiet.id,
  ]);

  expect(holders).toEqual(
    new Map([[caller.id, { assigneeEmployeeId: first.id, since: asked.createdAt }]]),
  );
});

test("leaves out a record the caller may not read", async ({ orm, seed }) => {
  const caller = await seed.employee();
  const holder = await seed.employee();
  const record = { recordType: "employee", recordId: holder.id };
  await seed.task({ assigneeEmployeeId: holder.id, record });
  const ctx = signedIn(orm, { employeeId: caller.id, profiles: [] });

  expect(await tasksOnEmployees(orm).listOpenTaskHolders(ctx, "employee", [holder.id])).toEqual(
    new Map(),
  );
});

function tasksOnEmployees(orm: Parameters<typeof taskService>[0]) {
  return taskService(orm, { recordTypes: { employee: employeeRecordType(orm) } });
}
