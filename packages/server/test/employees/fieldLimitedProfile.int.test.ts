import { employeeServices } from "@getbroccoli/api/testing";
import { PERMISSION_PROFILES, type Grant } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  adminWith,
  EXAMPLE_NATIONAL_INSURANCE,
  EXAMPLE_SALARY,
  expect,
  loadedExampleFields,
  signedIn,
  test,
} from "#test/support";

test("HR's grants alone let Ana change Carl's job title, location and NI", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  const leeds = await seed.location("Leeds");
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  const ctx = signedIn(orm, { employeeId: ana.id, grants: HR });

  await employees.updateEmployee(ctx, {
    id: carl.id,
    jobTitle: "Lead",
    locationId: leeds.id,
    fields: [niNumber],
  });

  expect(await employees.readEmployee(ADMIN, carl.id)).toMatchObject({
    jobTitle: "Lead",
    locationId: leeds.id,
  });
  const values = (await customFields.readValues(ctx, "employee", [carl.id])).get(carl.id)!;
  expect(values.find(({ field }) => field.id === NI)?.value).toBe(niNumber.valueJson);
});

test.for(["firstName", "departmentId", "startDate", "email", EXAMPLE_SALARY.id])(
  "HR's grants alone refuse Ana changing Carl's %s",
  async (field, { orm, seed }) => {
    const ana = await seed.employee({ firstName: "Ana" });
    const ben = await seed.employee({ firstName: "Ben" });
    const carl = await seed.employee({ firstName: "Carl" });
    await seed.manager(ben.id, ana.id);
    await seed.manager(carl.id, ben.id);
    const sales = await seed.department("Sales");
    const customFields = await loadedExampleFields(orm, [
      EXAMPLE_NATIONAL_INSURANCE,
      EXAMPLE_SALARY,
    ]);
    const employees = employeeServices(orm, { customFields });
    const ctx = signedIn(orm, { employeeId: ana.id, grants: HR });
    const changes = {
      firstName: { firstName: "Carlos" },
      departmentId: { departmentId: sales.id },
      startDate: { startDate: "2026-01-05" },
      email: { email: "carlos@example.com" },
      [EXAMPLE_SALARY.id]: { fields: [{ fieldId: EXAMPLE_SALARY.id, valueJson: 60000 }] },
    }[field];

    await expect(employees.updateEmployee(ctx, { id: carl.id, ...changes })).rejects.toMatchObject({
      code: "FORBIDDEN",
      fieldErrors: [{ field, code: "not_allowed" }],
    });

    expect(await employees.readEmployee(ADMIN, carl.id)).toEqual(carl);
  },
);

test("Employee and HR let Ana change Carl's job title and NI", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  const ctx = signedIn(orm, { employeeId: ana.id, grants: EMPLOYEE_AND_HR });

  await employees.updateEmployee(ctx, { id: carl.id, jobTitle: "Lead", fields: [niNumber] });

  expect(await employees.readEmployee(ADMIN, carl.id)).toMatchObject({ jobTitle: "Lead" });
  const values = (await customFields.readValues(ctx, "employee", [carl.id])).get(carl.id)!;
  expect(values.find(({ field }) => field.id === NI)?.value).toBe(niNumber.valueJson);
});

test("Employee and HR refuse Ana changing Carl's department", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  const sales = await seed.department("Sales");
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  const ctx = signedIn(orm, { employeeId: ana.id, grants: EMPLOYEE_AND_HR });

  await expect(
    employees.updateEmployee(ctx, { id: carl.id, departmentId: sales.id }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "departmentId", code: "not_allowed" }],
  });
});

test("without HR, Ana can neither change nor read Carl's NI", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(adminWith(orm, NI_WRITER), { id: carl.id, fields: [niNumber] });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] });

  await expect(
    employees.updateEmployee(ctx, { id: carl.id, fields: [{ fieldId: NI, valueJson: "AB1" }] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: NI, code: "not_allowed" }],
  });

  const values = (await customFields.readValues(ctx, "employee", [carl.id])).get(carl.id) ?? [];
  expect(values.map(({ field }) => field.id)).not.toContain(NI);
});

test("Ana reads Carl's NI but not the NI of someone outside her reports", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  const dan = await seed.employee({ firstName: "Dan" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  for (const { id } of [carl, dan]) {
    await employees.updateEmployee(adminWith(orm, NI_WRITER), { id, fields: [niNumber] });
  }
  const ctx = signedIn(orm, { employeeId: ana.id, grants: EMPLOYEE_AND_HR });

  const values = await customFields.readValues(ctx, "employee", [carl.id, dan.id]);

  expect(values.get(carl.id)!.find(({ field }) => field.id === NI)?.value).toBe(niNumber.valueJson);
  expect((values.get(dan.id) ?? []).map(({ field }) => field.id)).not.toContain(NI);
});

const NI = EXAMPLE_NATIONAL_INSURANCE.id;

/** HR's All reports row: View and Edit, Edit on Job title and Location, NI viewed and edited. */
const HR: Grant[] = [
  {
    key: "custom.hr.view",
    object: "employee",
    actions: ["read"],
    scope: "all_reports",
    sensitiveFields: [NI],
  },
  {
    key: "custom.hr.edit",
    object: "employee",
    actions: ["read", "update"],
    scope: "all_reports",
    fields: ["jobTitle", "locationId"],
    sensitiveFields: [NI],
  },
];

const EMPLOYEE_AND_HR = [...PERMISSION_PROFILES.EMPLOYEE.grants, ...HR];

const NI_WRITER: Grant = {
  key: "test.ni.manage.all",
  object: "employee",
  actions: ["read", "update"],
  scope: "all",
  sensitiveFields: [NI],
};

const niNumber = { fieldId: NI, valueJson: "QQ123456C" };
