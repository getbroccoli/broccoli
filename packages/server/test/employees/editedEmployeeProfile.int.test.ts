import { employeeServices, readProfileDefinitions } from "@getbroccoli/api/testing";
import { PERMISSION_PROFILES, type Grant } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  adminWith,
  EXAMPLE_NATIONAL_INSURANCE,
  expect,
  loadedExampleFields,
  signedIn,
  test,
} from "#test/support";

test("HR and Employee without All reports Edit let Ana change Carl's job title and NI", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });
  const hr = await seed.permissionProfile({ label: "HR", grants: HR });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", hr.key], definitions });

  await employees.updateEmployee(ctx, { id: carl.id, jobTitle: "Lead", fields: [niNumber] });

  expect(await employees.readEmployee(ADMIN, carl.id)).toMatchObject({ jobTitle: "Lead" });
  const values = (await customFields.readValues(ctx, "employee", [carl.id])).get(carl.id)!;
  expect(values.find(({ field }) => field.id === NI)?.value).toBe(niNumber.valueJson);
});

test("HR and Employee without All reports Edit refuse Ana changing Carl's first name", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });
  const hr = await seed.permissionProfile({ label: "HR", grants: HR });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", hr.key], definitions });

  await expect(
    employees.updateEmployee(ctx, { id: carl.id, firstName: "Carlos" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "firstName", code: "not_allowed" }],
  });
});

test("an Employee copy without sensitive fields does not reveal Carl's NI", async ({
  orm,
  seed,
}) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(carl.id, ana.id);
  await seed.builtInProfile({
    key: "EMPLOYEE",
    removed: ["employee.read.all"],
    added: [
      {
        key: "custom.read.reports",
        object: "employee",
        actions: ["read"],
        scope: "all_reports",
        replaces: "employee.read.all",
      },
    ],
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const customFields = await loadedExampleFields(orm, [EXAMPLE_NATIONAL_INSURANCE]);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(adminWith(orm, NI_WRITER), { id: carl.id, fields: [niNumber] });
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"], definitions });

  const values = (await customFields.readValues(ctx, "employee", [carl.id])).get(carl.id) ?? [];

  expect(values.map(({ field }) => field.id)).not.toContain(NI);
});

const NI = EXAMPLE_NATIONAL_INSURANCE.id;

/** HR's All reports row: View and Edit, Edit on Job title and Location, NI viewed and edited. */
const HR: Omit<Grant, "key">[] = [
  { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [NI] },
  {
    object: "employee",
    actions: ["read", "update"],
    scope: "all_reports",
    fields: ["jobTitle", "locationId"],
    sensitiveFields: [NI],
  },
];

const NI_WRITER: Grant = {
  key: "test.ni.manage.all",
  object: "employee",
  actions: ["read", "update"],
  scope: "all",
  sensitiveFields: [NI],
};

const niNumber = { fieldId: NI, valueJson: "QQ123456C" };
