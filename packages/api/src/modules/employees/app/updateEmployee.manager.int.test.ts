import { onTestFinished, vi } from "vitest";
import { sql } from "drizzle-orm";
import { addDays, todayInUtc } from "@getbroccoli/sdk/dates";
import { ormOf } from "@getbroccoli/sdk/db";

import {
  employeeServices,
  expect,
  expectBlockedBy,
  OWNER,
  recordChangedEvents,
  seedEmploymentEnd,
  test,
  type EmployeeServices,
} from "#test/support";

import { employeeRepository, employmentRepository } from "../db";

test("sets a person's manager and records their id and name", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    managerId: manager.id,
  });

  expect(await managerOf(employees, employee.id)).toEqual(manager);
  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toEqual(historyLine);
  expect(historyLine).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    reason: null,
    changes: [
      {
        field: "manager",
        oldValue: null,
        newValue: manager.id,
        oldLabel: null,
        newLabel: "Robin Reed",
      },
    ],
  });
});

test("shows the manager of a person who starts next month", async ({ orm, seed }) => {
  const employee = await seed.employee({ startDate: addDays(todayInUtc(), 30) });
  const manager = await seed.employee();
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });

  expect(await managerOf(employees, employee.id)).toEqual(manager);
});

test("keeps the manager when the start date moves", async ({ orm, seed }) => {
  const today = todayInUtc();
  const employee = await seed.employee({ startDate: addDays(today, -30) });
  const manager = await seed.employee();
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });
  const startDate = addDays(today, 30);

  await employees.updateEmployee(OWNER, { id: employee.id, startDate });

  expect(await managerOf(employees, employee.id)).toEqual(manager);
  expect(await employees.readStartDates(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, startDate]]),
  );
});

test("changes a manager and records both managers' ids and names", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const previous = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const next = await seed.employee({ firstName: "Taylor", lastName: "Brook" });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, managerId: previous.id });

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    managerId: next.id,
  });

  expect(await managerOf(employees, employee.id)).toEqual(next);
  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(2);
  expect(edges[0]!.node).toEqual(historyLine);
  expect(historyLine).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    changes: [
      {
        field: "manager",
        oldValue: previous.id,
        newValue: next.id,
        oldLabel: "Robin Reed",
        newLabel: "Taylor Brook",
      },
    ],
  });
});

test("clears a manager and records their removed id and name", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    managerId: null,
  });

  expect(await managerOf(employees, employee.id)).toBeNull();
  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(2);
  expect(edges[0]!.node).toEqual(historyLine);
  expect(historyLine).toMatchObject({
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    changes: [
      {
        field: "manager",
        oldValue: manager.id,
        newValue: null,
        oldLabel: "Robin Reed",
        newLabel: null,
      },
    ],
  });
});

test("leaves the manager unchanged when managerId is absent", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    firstName: "Taylor",
  });

  expect(await managerOf(employees, employee.id)).toEqual(manager);
  expect(historyLine?.changes).toEqual([
    { field: "firstName", oldValue: "Avery", newValue: "Taylor" },
  ]);
});

test("setting the same manager again records nothing", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });
  const before = await employees.readEmployeeHistory(OWNER, employee.id, {});
  const { transact, events } = recordChangedEvents(orm);

  const { historyLine } = await employeeServices(orm, { transact }).updateEmployee(OWNER, {
    id: employee.id,
    managerId: manager.id,
  });

  expect(historyLine).toBeNull();
  expect(await managerOf(employees, employee.id)).toEqual(manager);
  expect(await employees.readEmployeeHistory(OWNER, employee.id, {})).toEqual(before);
  expect(events).toEqual([]);
});

test.for(["00000000-0000-4000-8000-000000000001", "not-a-uuid"])(
  "refuses an unknown manager %s without saving other fields",
  async (managerId, { orm, seed }) => {
    const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
    const manager = await seed.employee({ firstName: "Robin", lastName: "Reed" });
    const employees = employeeServices(orm);
    await employees.updateEmployee(OWNER, { id: employee.id, managerId: manager.id });
    const before = await employees.readEmployeeHistory(OWNER, employee.id, {});

    await expect(
      employees.updateEmployee(OWNER, { id: employee.id, managerId, firstName: "Taylor" }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "managerId", code: "not_found" }],
    });

    expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
    expect(await managerOf(employees, employee.id)).toEqual(manager);
    expect(await employees.readEmployeeHistory(OWNER, employee.id, {})).toEqual(before);
  },
);

test("refuses making a person their own manager without changing them", async ({ orm, seed }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const employees = employeeServices(orm);

  await expect(
    employees.updateEmployee(OWNER, {
      id: employee.id,
      managerId: employee.id,
      firstName: "Taylor",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "managerId", code: "self" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect(await managerOf(employees, employee.id)).toBeNull();
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("refuses a manager who reports through two levels without changing the reporting lines", async ({
  orm,
  seed,
}) => {
  const avery = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const robin = await seed.employee({ firstName: "Robin", lastName: "Reed" });
  const taylor = await seed.employee({ firstName: "Taylor", lastName: "Brook" });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: robin.id, managerId: avery.id });
  await employees.updateEmployee(OWNER, { id: taylor.id, managerId: robin.id });

  await expect(
    employees.updateEmployee(OWNER, {
      id: avery.id,
      managerId: taylor.id,
      firstName: "Quinn",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "managerId", code: "loop" }],
  });

  expect(await employees.readEmployee(OWNER, avery.id)).toEqual(avery);
  expect(await managerOf(employees, avery.id)).toBeNull();
  expect(await managerOf(employees, robin.id)).toEqual(avery);
  expect(await managerOf(employees, taylor.id)).toEqual(robin);
  expect((await employees.readEmployeeHistory(OWNER, avery.id, {})).edges).toEqual([]);
});

test("refuses a loop through a manager who starts next month", async ({ orm, seed }) => {
  const avery = await seed.employee();
  const robin = await seed.employee({ startDate: addDays(todayInUtc(), 30) });
  const taylor = await seed.employee();
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: avery.id, managerId: robin.id });
  await employees.updateEmployee(OWNER, { id: robin.id, managerId: taylor.id });

  await expect(
    employees.updateEmployee(OWNER, { id: taylor.id, managerId: avery.id }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "managerId", code: "loop" }],
  });
});

test("a start date edit waiting for a manager change lets it finish", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee();
  const manager = await seed.employee();
  const startDate = addDays(todayInUtc(), 30);
  const employees = employeeServices(orm);
  const managerReady = Promise.withResolvers<number>();
  const releaseManager = Promise.withResolvers<void>();
  const managing = transact(async (tx) => {
    await employmentRepository(tx).lockForWrites();
    const { rows } = await ormOf(tx).execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    managerReady.resolve(rows[0]!.pid);
    await releaseManager.promise;
    await employeeRepository(tx).lockByIds([employee.id]);
    await employmentRepository(tx).setManagers(new Map([[employee.id, manager.id]]), todayInUtc());
  });
  const blockingPid = await managerReady.promise;

  const results = Promise.allSettled([
    managing,
    employees.updateEmployee(OWNER, { id: employee.id, startDate }),
  ]);
  try {
    await expectBlockedBy(orm, blockingPid);
  } finally {
    releaseManager.resolve();
    await results;
  }

  expect(await results).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
  expect(await employees.readStartDates(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, startDate]]),
  );
  expect(await managerOf(employees, employee.id)).toEqual(manager);
});

test("refuses Sam as a new manager the day after he leaves", async ({ orm, seed }) => {
  firstOfJuly();
  const sam = await seed.employee({ firstName: "Sam" });
  const ana = await seed.employee({ firstName: "Ana" });
  await seedEmploymentEnd(orm, sam.id, "2027-06-30");

  await expect(
    employeeServices(orm).updateEmployee(OWNER, { id: ana.id, managerId: sam.id }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "managerId", code: "left", message: "Sam left on 30 Jun 2027." }],
  });
});

test("accepts Sam as a new manager through his last day", async ({ orm, seed }) => {
  firstOfJuly();
  const sam = await seed.employee({ firstName: "Sam" });
  const ana = await seed.employee({ firstName: "Ana" });
  await seedEmploymentEnd(orm, sam.id, "2027-07-01");
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id: ana.id, managerId: sam.id });

  expect(await managerOf(employees, ana.id)).toEqual(sam);
});

test("changes Sam's manager after Sam leaves", async ({ orm, seed }) => {
  firstOfJuly();
  const sam = await seed.employee({ firstName: "Sam" });
  const priya = await seed.employee({ firstName: "Priya" });
  await seedEmploymentEnd(orm, sam.id, "2027-06-30");
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id: sam.id, managerId: priya.id });

  expect(await managerOf(employees, sam.id)).toEqual(priya);
});

test("accepts an unchanged manager who has left when editing Ana's job title", async ({
  orm,
  seed,
}) => {
  firstOfJuly();
  const sam = await seed.employee({ firstName: "Sam" });
  const ana = await seed.employee({ firstName: "Ana" });
  await seed.manager(ana.id, sam.id);
  await seedEmploymentEnd(orm, sam.id, "2027-06-30");
  const employees = employeeServices(orm);

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: ana.id,
    managerId: sam.id,
    jobTitle: "Lead",
  });

  expect(historyLine?.changes).toMatchObject([{ field: "jobTitle", newValue: "Lead" }]);
});

function firstOfJuly() {
  vi.setSystemTime(new Date("2027-07-01T12:00:00Z"));
  onTestFinished(() => void vi.useRealTimers());
}

async function managerOf(employees: EmployeeServices, id: string) {
  return (await employees.readManagers(OWNER, [id])).get(id) ?? null;
}
