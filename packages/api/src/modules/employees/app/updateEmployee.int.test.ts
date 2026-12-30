import { sql } from "drizzle-orm";
import { assert } from "vitest";
import { addDays, todayInUtc } from "@getbroccoli/sdk/dates";
import { ormOf } from "@getbroccoli/sdk/db";

import {
  calendarDate,
  seedEmploymentEnd,
  recordChangedEvents,
  employeeServices,
  expect,
  expectBlockedBy,
  expectHistoryReplaysTo,
  OWNER,
  test,
} from "#test/support";

import { employeeRepository, employmentRepository, employments } from "../db";

test.for([
  { action: "sets", previous: null, endDate: "2027-06-30" },
  { action: "moves", previous: "2027-06-30", endDate: "2027-07-31" },
  { action: "clears", previous: "2027-06-30", endDate: null },
])("$action the end date with one history line", async ({ previous, endDate }, { orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam" });
  if (previous) await seedEmploymentEnd(orm, id, previous);
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id, endDate });

  expect(await employees.readEndDates(OWNER, [id])).toEqual(
    endDate ? new Map([[id, endDate]]) : new Map(),
  );
  const { edges } = await employees.readEmployeeHistory(OWNER, id, {});
  expect(edges).toMatchObject([
    { node: { changes: [{ field: "endDate", oldValue: previous, newValue: endDate }] } },
  ]);
});

test("keeps the end date when only the job title changes", async ({ orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam" });
  await seedEmploymentEnd(orm, id, "2027-06-30");
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id, jobTitle: "Lead" });

  expect((await employees.readEndDates(OWNER, [id])).get(id)).toBe("2027-06-30");
});

test("refuses an end date before the start", async ({ orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam", startDate: "2027-07-01" });

  await expect(
    employeeServices(orm).updateEmployee(OWNER, { id, endDate: "2027-06-30" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "endDate", code: "before_start" }],
  });
});

test("refuses moving the start beyond the end date", async ({ orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam" });
  await seedEmploymentEnd(orm, id, "2027-06-30");

  await expect(
    employeeServices(orm).updateEmployee(OWNER, { id, startDate: "2027-07-01" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "startDate", code: "after_end" }],
  });
});

test("moves both dates beyond the old end in one edit", async ({ orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam", startDate: "2027-01-01" });
  await seedEmploymentEnd(orm, id, "2027-06-30");
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id, startDate: "2027-07-01", endDate: "2027-12-31" });

  expect((await employees.readStartDates(OWNER, [id])).get(id)).toBe("2027-07-01");
  expect((await employees.readEndDates(OWNER, [id])).get(id)).toBe("2027-12-31");
});

test("ends only the latest employment", async ({ orm, seed }) => {
  const { id } = await seed.employee({ firstName: "Sam", startDate: "2027-01-01" });
  await orm.insert(employments).values({
    employeeId: id,
    startDate: calendarDate("2025-01-01"),
    endDate: calendarDate("2025-12-31"),
  });

  await employeeServices(orm).updateEmployee(OWNER, { id, endDate: "2027-06-30" });

  expect((await employmentRepository(orm).findPeriods([id])).get(id)).toMatchObject([
    { startDate: "2025-01-01", endDate: "2025-12-31" },
    { startDate: "2027-01-01", endDate: "2027-06-30" },
  ]);
});

test("saves a manager with other fields in one history line", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const { transact, events } = recordChangedEvents(orm);
  const employees = employeeServices(orm, { transact });

  const updated = await employees.updateEmployee(OWNER, {
    id: employee.id,
    firstName: "Taylor",
    managerId: manager.id,
  });

  expect((await employees.readManagers(OWNER, [employee.id])).get(employee.id)).toEqual(manager);
  expect((await employees.readEmployee(OWNER, employee.id))?.firstName).toBe("Taylor");
  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(updated.historyLine).toEqual(edges[0]!.node);
  expect(updated.historyLine).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    reason: null,
    changes: [
      { field: "firstName", oldValue: "Avery", newValue: "Taylor" },
      {
        field: "manager",
        oldValue: null,
        newValue: manager.id,
        oldLabel: null,
        newLabel: "Robin Reed",
      },
    ],
  });
  expect(events).toEqual([
    {
      historyId: updated.historyLine!.id,
      recordType: "employee",
      recordId: employee.id,
      operation: "UPDATED",
      fields: ["firstName", "manager"],
      causeKind: "EDITED_DIRECTLY",
      causeRef: null,
    },
  ]);
});

test("changes only sent fields and records their old and normalised new values", async ({
  orm,
}) => {
  const employees = employeeServices(orm);
  const employee = await employees.createEmployee(OWNER, {
    firstName: "Avery",
    lastName: "Stone",
    email: "avery@example.com",
    jobTitle: "Engineer",
    startDate: "2026-02-28",
  });
  assert(employee);

  const { transact, events } = recordChangedEvents(orm);

  const updated = await employeeServices(orm, {
    transact,
  }).updateEmployee(OWNER, {
    id: employee.id,
    firstName: "  Robin  ",
    email: "  ROBIN@EXAMPLE.COM  ",
    jobTitle: "  Lead  ",
    changeReason: "  Promoted  ",
  });

  expect(updated.employee).toEqual({
    ...employee,
    firstName: "Robin",
    email: "robin@example.com",
    jobTitle: "Lead",
  });
  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(updated.employee);
  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(2);
  expect(edges[0]!.node).toMatchObject({
    recordType: "employee",
    recordId: employee.id,
    operation: "UPDATED",
    occurredAt: expect.any(Date) as unknown,
    author: { kind: "SIGNED_IN_USER", id: OWNER.user!.userId },
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    reason: "Promoted",
    changes: [
      { field: "firstName", oldValue: "Avery", newValue: "Robin" },
      { field: "email", oldValue: "avery@example.com", newValue: "robin@example.com" },
      { field: "jobTitle", oldValue: "Engineer", newValue: "Lead" },
    ],
  });
  expect(events).toEqual([
    {
      historyId: edges[0]!.node.id,
      recordType: "employee",
      recordId: employee.id,
      operation: "UPDATED",
      fields: ["firstName", "email", "jobTitle"],
      causeKind: "EDITED_DIRECTLY",
      causeRef: null,
    },
  ]);
  await expectHistoryReplaysTo(orm, employee.id);
});

test("an update returns the history line it appended", async ({ orm, seed }) => {
  const employee = await seed.employee({ jobTitle: "Engineer" });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    jobTitle: "Lead",
  });

  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(historyLine).toEqual(edges[0]!.node);
});

test.for(["jobTitle", "startDate"] as const)("clears %s when sent null", async (field, { orm }) => {
  const employees = employeeServices(orm);
  const input = {
    firstName: "Avery",
    lastName: "Stone",
    email: "avery@example.com",
    jobTitle: "Engineer",
    startDate: "2026-02-28",
  };
  const employee = await employees.createEmployee(OWNER, input);
  assert(employee);

  await employees.updateEmployee(OWNER, { id: employee.id, [field]: null, changeReason: "  " });

  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges[0]!.node).toMatchObject({
    reason: null,
    changes: [{ field, oldValue: input[field], newValue: null }],
  });
  await expectHistoryReplaysTo(orm, employee.id);
});

test("a save with unchanged values records no line and publishes nothing", async ({ orm }) => {
  const { transact, events } = recordChangedEvents(orm);
  const employee = await employeeServices(orm).createEmployee(OWNER, {
    firstName: "Avery",
    lastName: "Stone",
    email: "avery@example.com",
    jobTitle: "Engineer",
  });
  assert(employee);
  const employees = employeeServices(orm, { transact });
  const before = await employees.readEmployeeHistory(OWNER, employee.id, {});

  const updated = await employees.updateEmployee(OWNER, {
    id: employee.id,
    firstName: "  Avery  ",
    email: "AVERY@EXAMPLE.COM",
    jobTitle: "Engineer",
    changeReason: "No change",
  });

  expect(updated.employee).toEqual(employee);
  expect(updated.historyLine).toBeNull();
  expect(await employees.readEmployeeHistory(OWNER, employee.id, {})).toEqual(before);
  expect(events).toEqual([]);
});

test("refuses a taken email without changing the employee or history", async ({ orm, seed }) => {
  await seed.employee({ email: "taken@example.com" });
  const employees = employeeServices(orm);
  const employee = await employees.createEmployee(OWNER, {
    firstName: "Avery",
    lastName: "Stone",
    email: "avery@example.com",
  });
  assert(employee);
  const before = await employees.readEmployeeHistory(OWNER, employee.id, {});

  await expect(
    employees.updateEmployee(OWNER, {
      id: employee.id,
      email: "TAKEN@EXAMPLE.COM",
      jobTitle: "Lead",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "email", code: "taken" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect(await employees.readEmployeeHistory(OWNER, employee.id, {})).toEqual(before);
});

test.for(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])(
  "refuses an update to unknown id %s",
  async (id, { orm }) => {
    await expect(
      employeeServices(orm).updateEmployee(OWNER, { id, jobTitle: "Lead" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "No employee has this id.",
    });
  },
);

test("refuses a reason longer than 500 characters", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const employees = employeeServices(orm);

  await expect(
    employees.updateEmployee(OWNER, {
      id: employee.id,
      jobTitle: "Lead",
      changeReason: "x".repeat(501),
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "changeReason", code: "too_long" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("clears the email of someone who does not sign in, and gives it back", async ({
  orm,
  seed,
}) => {
  const { id } = await seed.employee({ email: "sam@example.com" });
  const { updateEmployee } = employeeServices(orm);

  expect((await updateEmployee(OWNER, { id, email: null })).employee?.email).toBeNull();
  expect((await updateEmployee(OWNER, { id, email: "sam@example.com" })).employee?.email).toBe(
    "sam@example.com",
  );
});

test("keeps the email of someone who signs in", async ({ orm, seed }) => {
  const user = await seed.user({ email: "sam@example.com" });
  const { id } = await seed.employee({ email: user.email, userId: user.id });
  const employees = employeeServices(orm);

  await expect(employees.updateEmployee(OWNER, { id, email: null })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "email", code: "required" }],
  });

  expect(await employees.readEmployee(OWNER, id)).toMatchObject({ email: "sam@example.com" });
});

test.for(["firstName", "lastName"] as const)(
  "refuses null for required field %s",
  async (field, { orm, seed }) => {
    const employee = await seed.employee();
    const employees = employeeServices(orm);

    await expect(
      employees.updateEmployee(OWNER, { id: employee.id, [field]: null }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field, code: "required" }],
    });

    expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
    expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
  },
);

test("a start date edit that waited for another records the date that one stored", async ({
  orm,
  seed,
  transact,
}) => {
  const startDate = todayInUtc();
  const changedDate = addDays(startDate, 30);
  const employee = await seed.employee({ startDate });
  const employees = employeeServices(orm);
  const editReady = Promise.withResolvers<number>();
  const releaseEdit = Promise.withResolvers<void>();
  const editing = transact(async (tx) => {
    await employeeRepository(tx).lockByIds([employee.id]);
    await employmentRepository(tx).setStartDate(employee.id, changedDate);
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    editReady.resolve(rows[0]!.pid);
    await releaseEdit.promise;
  });
  const blockingPid = await editReady.promise;

  const results = Promise.allSettled([
    editing,
    employees.updateEmployee(OWNER, { id: employee.id, startDate }),
  ]);
  try {
    await expectBlockedBy(orm, blockingPid);
  } finally {
    releaseEdit.resolve();
    await results;
  }

  expect(await results).toMatchObject([
    { status: "fulfilled" },
    {
      status: "fulfilled",
      value: {
        historyLine: {
          changes: [{ field: "startDate", oldValue: changedDate, newValue: startDate }],
        },
      },
    },
  ]);
});
