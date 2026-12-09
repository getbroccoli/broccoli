import { customFieldSettingsService, employeeServices } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import { ADMIN, expect, loadedExampleFields, signedIn, test } from "#test/support";

test("a grant listing its fields cannot write a new Settings field", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const carl = await seed.employee({ firstName: "Carl" });
  const { employees, customFields } = await withTShirtSize(orm);
  const ctx = signedIn(orm, { employeeId: ana.id, grants: [{ ...editor, fields: ["jobTitle"] }] });

  await expect(
    employees.updateEmployee(ctx, { id: carl.id, fields: [medium] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    fieldErrors: [{ field: "custom.tShirtSize", code: "not_allowed" }],
  });

  expect(await sizeOf(customFields, carl.id)).toBeNull();
});

test("a grant on every field writes a new Settings field", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const carl = await seed.employee({ firstName: "Carl" });
  const { employees, customFields } = await withTShirtSize(orm);
  const ctx = signedIn(orm, { employeeId: ana.id, grants: [{ ...editor, fields: "*" }] });

  await employees.updateEmployee(ctx, { id: carl.id, fields: [medium] });

  expect(await sizeOf(customFields, carl.id)).toBe("m");
});

test("an employee without edit rights cannot write a Settings field", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const carl = await seed.employee({ firstName: "Carl" });
  const { employees, customFields } = await withTShirtSize(orm);
  const ctx = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] });

  await expect(
    employees.updateEmployee(ctx, { id: carl.id, fields: [medium] }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect(await sizeOf(customFields, carl.id)).toBeNull();
});

test("refuses writing an inactive Settings field", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const { employees, settings } = await withTShirtSize(orm);
  await settings.updateCustomField(ADMIN, { id: "custom.tShirtSize", active: false });

  await expect(employees.updateEmployee(ADMIN, { id, fields: [medium] })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "custom.tShirtSize", code: "unknown" }],
  });
});

test("refuses sorting by an inactive Settings field", async ({ orm }) => {
  const { employees, settings } = await withTShirtSize(orm);
  await settings.updateCustomField(ADMIN, { id: "custom.tShirtSize", active: false });

  await expect(
    employees.listEmployees(ADMIN, {
      orderBy: { field: "CUSTOM_FIELD", customFieldId: "custom.tShirtSize", direction: "ASC" },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "The input is invalid.",
    fieldErrors: [{ field: "orderBy.customFieldId", code: "not_found" }],
  });
});

const editor: Grant = {
  key: "custom.editor",
  object: "employee",
  actions: ["read", "update"],
  scope: "all",
};

const medium = { fieldId: "custom.tShirtSize", valueJson: "m" };

async function withTShirtSize(orm: Orm) {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  await settings.createCustomField(ADMIN, {
    recordType: "employee",
    type: "choice",
    label: "T-shirt size",
    options: [{ label: "S" }, { label: "M" }, { label: "L" }],
  });
  return { customFields, settings, employees: employeeServices(orm, { customFields }) };
}

async function sizeOf(
  customFields: Awaited<ReturnType<typeof loadedExampleFields>>,
  employeeId: string,
) {
  const values = (await customFields.readValues(ADMIN, "employee", [employeeId])).get(employeeId)!;
  return values.find(({ field }) => field.id === "custom.tShirtSize")?.value;
}
