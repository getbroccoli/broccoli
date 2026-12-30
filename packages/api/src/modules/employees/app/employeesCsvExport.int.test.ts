import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import { sql } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  customFieldsService,
  employeeServices,
  expect,
  signedIn,
  test,
} from "#test/support";
import { employeesCsvExport } from "./employeesCsvExport";

const PAYROLL_NUMBER = "example.payrollNumber";

test("writes a row per person with the custom fields the caller may read", async ({
  orm,
  seed,
}) => {
  const customFields = customFieldsService(orm, [{ id: "example", fields: FIELDS }]);
  await customFields.load();
  const department = await seed.department("Finance");
  const location = await seed.location("Leeds");
  const amara = await seed.employee({
    firstName: "Amara",
    lastName: "Okafor",
    email: "amara@example.com",
  });
  const sam = await seed.employee({
    firstName: "Sam",
    lastName: "Patel",
    email: "sam@example.com",
    jobTitle: "Accountant",
    startDate: "2026-03-02",
    departmentId: department.id,
    locationId: location.id,
  });
  await seed.manager(sam.id, amara.id);
  const saved = {
    "example.shift": "early",
    "example.buddy": amara.id,
    "example.drives": true,
    [PAYROLL_NUMBER]: "0042",
  };
  await orm.execute(
    sql`update employees set fields = ${JSON.stringify(saved)}::jsonb where id = ${sam.id}`,
  );
  const format = employeesCsvExport(employeeServices(orm, { customFields }), customFields);
  const tableFor = async (ctx: SecurityContext) => {
    const { rows } = await format.write(ctx, [sam.id, amara.id], {});
    return [Object.keys(rows[0]!), ...rows.map((row) => Object.values(row))];
  };

  // prettier-ignore
  const [headers, sams, amaras] = [
    ["First name", "Last name", "Work email", "Job title", "Manager", "Department", "Location", "Start date", "Shift", "Manager (2)", "Drives"],
    ["Sam", "Patel", "sam@example.com", "Accountant", "Amara Okafor", "Finance", "Leeds", "2026-03-02", "Early shift", "Amara Okafor", "Yes"],
    ["Amara", "Okafor", "amara@example.com", "", "", "", "", "", "", "", ""],
  ];
  expect(await tableFor(ADMIN)).toEqual([headers, sams, amaras]);

  const payroll = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "example.payroll",
        object: "employee",
        actions: ["read"],
        scope: "all",
        sensitiveFields: [PAYROLL_NUMBER],
      },
    ],
  });
  expect(await tableFor(payroll)).toEqual([
    [...headers, "Payroll number"],
    [...sams, "0042"],
    [...amaras, ""],
  ]);
});

test("leaves the email of a person without one empty", async ({ orm, seed }) => {
  const customFields = customFieldsService(orm, []);
  await customFields.load();
  const amara = await seed.employee({ firstName: "Amara", email: null });
  const format = employeesCsvExport(employeeServices(orm, { customFields }), customFields);

  const { rows } = await format.write(ADMIN, [amara.id], {});

  expect(Object.values(rows[0]!).slice(0, 3)).toEqual(["Amara", amara.lastName, ""]);
});

const FIELDS: CustomFieldDeclaration[] = [
  {
    id: "example.shift",
    on: "Employee",
    type: "choice",
    label: "Shift",
    position: 10,
    options: [{ id: "early", label: "Early shift", position: 10 }],
  },
  { id: "example.buddy", on: "Employee", type: "person", label: "Manager", position: 20 },
  { id: "example.drives", on: "Employee", type: "boolean", label: "Drives", position: 30 },
  {
    id: PAYROLL_NUMBER,
    on: "Employee",
    type: "text",
    label: "Payroll number",
    position: 40,
    sensitive: true,
  },
];
