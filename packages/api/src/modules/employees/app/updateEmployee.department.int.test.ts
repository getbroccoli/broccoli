import { assert } from "vitest";

import { ADMIN, EMPLOYEE, employeeServices, expect, OWNER, signedIn, test } from "#test/support";

test("sets a person's department and records its id and name", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const employees = employeeServices(orm);
  const employee = await employees.createEmployee(OWNER, {
    firstName: "Avery",
    lastName: "Stone",
    email: "avery@example.com",
  });
  assert(employee);

  const { historyLine } = await employees.updateEmployee(ADMIN, {
    id: employee.id,
    departmentId: department.id,
  });

  expect(await employees.readEmployee(EMPLOYEE, employee.id)).toMatchObject({
    departmentId: department.id,
  });
  expect(historyLine).toMatchObject({
    operation: "UPDATED",
    changes: [
      {
        field: "department",
        oldValue: null,
        newValue: department.id,
        oldLabel: null,
        newLabel: "Engineering",
      },
    ],
  });
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges[0]!.node).toEqual(
    historyLine,
  );
});

test("changes a department and records both departments' ids and names", async ({ orm, seed }) => {
  const previous = await seed.department("Engineering");
  const next = await seed.department("Platform");
  const employee = await seed.employee({ departmentId: previous.id });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.updateEmployee(OWNER, {
    id: employee.id,
    departmentId: next.id,
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toMatchObject({ departmentId: next.id });
  expect(historyLine?.changes).toEqual([
    {
      field: "department",
      oldValue: previous.id,
      newValue: next.id,
      oldLabel: "Engineering",
      newLabel: "Platform",
    },
  ]);
});

test("clears a department and records the removed id and name", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const employee = await seed.employee({ departmentId: department.id });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.updateEmployee(ADMIN, {
    id: employee.id,
    departmentId: null,
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toMatchObject({ departmentId: null });
  expect(historyLine?.changes).toEqual([
    {
      field: "department",
      oldValue: department.id,
      newValue: null,
      oldLabel: "Engineering",
      newLabel: null,
    },
  ]);
});

test("leaves a department unchanged when departmentId is not given", async ({ orm, seed }) => {
  const department = await seed.department("Engineering");
  const employee = await seed.employee({ departmentId: department.id });
  const employees = employeeServices(orm);

  await employees.updateEmployee(OWNER, { id: employee.id, jobTitle: "Engineer" });

  expect(await employees.readEmployee(OWNER, employee.id)).toMatchObject({
    departmentId: department.id,
  });
});

test("keeps history labels when the departments are renamed later", async ({ orm, seed }) => {
  const previous = await seed.department("Engineering");
  const next = await seed.department("Platform");
  const employee = await seed.employee({ departmentId: previous.id });
  const employees = employeeServices(orm);
  await employees.updateEmployee(OWNER, { id: employee.id, departmentId: next.id });

  await employees.updateDepartment(OWNER, { id: previous.id, name: "Engineering office" });
  await employees.updateDepartment(OWNER, { id: next.id, name: "Platform office" });

  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node.changes).toEqual([
    {
      field: "department",
      oldValue: previous.id,
      newValue: next.id,
      oldLabel: "Engineering",
      newLabel: "Platform",
    },
  ]);
});

test("refuses a department id that names no department without saving other changes", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee({ firstName: "Avery" });
  const employees = employeeServices(orm);

  await expect(
    employees.updateEmployee(OWNER, {
      id: employee.id,
      firstName: "Robin",
      departmentId: "00000000-0000-4000-8000-000000000001",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "departmentId", code: "not_found" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("refuses an employee changing their own department", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const department = await seed.department("Engineering");
  const ctx = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: employee.id });
  const employees = employeeServices(orm);

  await expect(
    employees.updateEmployee(ctx, { id: employee.id, departmentId: department.id }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change some of these fields.",
    fieldErrors: [{ field: "departmentId", code: "not_allowed" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("refuses a manager changing a report's department", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const employee = await seed.employee();
  const department = await seed.department("Engineering");
  await seed.manager(employee.id, manager.id);
  const ctx = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: manager.id });
  const employees = employeeServices(orm);

  await expect(
    employees.updateEmployee(ctx, { id: employee.id, departmentId: department.id }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change some of these fields.",
    fieldErrors: [{ field: "departmentId", code: "not_allowed" }],
  });

  expect(await employees.readEmployee(OWNER, employee.id)).toEqual(employee);
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("lists employees filtered by department", async ({ orm, seed }) => {
  const engineering = await seed.department("Engineering");
  const sales = await seed.department("Sales");
  const emily = await seed.employee({ firstName: "Emily", departmentId: engineering.id });
  await seed.employee({ firstName: "Sam", departmentId: sales.id });
  const { listEmployees } = employeeServices(orm);

  const page = await listEmployees(OWNER, {
    filter: { fields: [{ field: "department", equalsJson: engineering.id }] },
  });

  expect(page.edges.map((edge) => edge.node.id)).toEqual([emily.id]);
});
