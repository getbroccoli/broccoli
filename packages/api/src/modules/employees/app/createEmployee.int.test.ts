import { assert } from "vitest";

import {
  employeeServices,
  expectHistoryReplaysTo,
  expect,
  OWNER,
  signedIn,
  test,
  workingPatternService,
} from "#test/support";

test("creates an employee and returns it normalised", async ({ orm }) => {
  const { createEmployee, readStartDates } = employeeServices(orm);

  const employee = await createEmployee(OWNER, {
    firstName: "  Employee  ",
    lastName: "  One  ",
    email: "  Employee.One@EXAMPLE.COM  ",
    jobTitle: "  Engineer  ",
    startDate: "2026-02-28",
  });
  assert(employee);

  expect(employee).toMatchObject({
    firstName: "Employee",
    lastName: "One",
    email: "employee.one@example.com",
    jobTitle: "Engineer",
  });
  expect(await readStartDates(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, "2026-02-28"]]),
  );
  expect(employee.id).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
  expect(employee.createdAt).toBeInstanceOf(Date);
});

test("creates people without an email, each with their own start date", async ({ orm }) => {
  const { createEmployee, readStartDates } = employeeServices(orm);

  const sam = await createEmployee(OWNER, {
    firstName: "Sam",
    lastName: "Patel",
    startDate: "2026-02-28",
  });
  const mia = await createEmployee(OWNER, {
    firstName: "Mia",
    lastName: "Jones",
    startDate: "2026-03-02",
  });

  assert(sam && mia);
  expect([sam.email, mia.email]).toEqual([null, null]);
  expect(await readStartDates(OWNER, [sam.id, mia.id])).toEqual(
    new Map([
      [sam.id, "2026-02-28"],
      [mia.id, "2026-03-02"],
    ]),
  );
});

test("refuses an email that differs only in case", async ({ orm, seed }) => {
  const { createEmployee } = employeeServices(orm);
  await seed.employee({ email: "employee.one@example.com" });

  await expect(
    createEmployee(OWNER, {
      firstName: "Employee",
      lastName: "Two",
      email: "EMPLOYEE.ONE@EXAMPLE.COM",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The input is invalid.",
    fieldErrors: [{ field: "email", code: "taken" }],
  });
});

test("refuses invalid input with one field error per field", async ({ orm }) => {
  const { createEmployee } = employeeServices(orm);

  await expect(
    createEmployee(OWNER, {
      firstName: "   ",
      lastName: "One",
      email: "not-an-email",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The input is invalid.",
    fieldErrors: [
      { field: "firstName", code: "required" },
      { field: "email", code: "invalid" },
    ],
  });
});

test("creation records each populated field in a history line", async ({ orm }) => {
  const employees = employeeServices(orm);

  const employee = await employees.createEmployee(OWNER, {
    firstName: "  Avery  ",
    lastName: "Stone",
    email: "AVERY@EXAMPLE.COM",
    jobTitle: "Engineer",
    startDate: "2026-02-28",
  });
  assert(employee);

  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toMatchObject({
    recordType: "employee",
    recordId: employee.id,
    operation: "CREATED",
    author: { kind: "SIGNED_IN_USER", id: OWNER.user!.userId },
    cause: { kind: "EDITED_DIRECTLY", ref: null },
    reason: null,
    changes: [
      { field: "firstName", oldValue: null, newValue: "Avery" },
      { field: "lastName", oldValue: null, newValue: "Stone" },
      { field: "email", oldValue: null, newValue: "avery@example.com" },
      { field: "jobTitle", oldValue: null, newValue: "Engineer" },
      { field: "startDate", oldValue: null, newValue: "2026-02-28" },
    ],
  });
  await expectHistoryReplaysTo(orm, employee.id);
});

test("starts an employee on their location's default terms", async ({ orm, seed }) => {
  const { createLocation, createEmployee } = employeeServices(orm);
  const termsId = await seed.terms("Scotland");
  const { id: locationId } = await createLocation(OWNER, { name: "Edinburgh", termsId });

  const employee = await createEmployee(OWNER, {
    firstName: "Employee",
    lastName: "One",
    email: "employee.one@example.com",
    locationId,
  });
  assert(employee);

  expect(employee.locationId).toBe(locationId);
  const terms = await workingPatternService(orm).readEmploymentTerms(OWNER, {
    employeeIds: [employee.id],
  });
  expect(terms.get(employee.id)).toMatchObject({ periods: [{ termsId }] });
  await expectHistoryReplaysTo(orm, employee.id);
});

test.for([
  ["every person", "all", true],
  ["only their direct reports", "direct_reports", false],
] as const)(
  "says who may add people: a create grant on %s",
  async ([, scope, allowed], { orm }) => {
    const ctx = signedIn(orm, {
      employeeId: null,
      grants: [{ key: "add", object: "employee", actions: ["create"], scope }],
    });

    expect(await employeeServices(orm).canCreateEmployee(ctx)).toBe(allowed);
  },
);

test("refuses a location that does not exist and adds nobody", async ({ orm }) => {
  const { createEmployee } = employeeServices(orm);
  const input = { firstName: "Employee", lastName: "One", email: "employee.one@example.com" };

  await expect(
    createEmployee(OWNER, { ...input, locationId: "00000000-0000-4000-8000-000000000000" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "locationId", code: "not_found" }],
  });

  expect(await createEmployee(OWNER, input)).toMatchObject({ locationId: null });
});
