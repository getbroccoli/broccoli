import {
  customFieldSettingsService,
  employeeServices,
  permissionProfileService,
  readProfileDefinitions,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import { type Grant, PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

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

test("saves a profile whose Edit names an inactive field, and the field edits again once active", async ({
  orm,
  seed,
}) => {
  const alice = await seed.employee({ firstName: "Alice" });
  const bob = await seed.employee({ firstName: "Bob" });
  const { customFields, settings, employees } = await withTShirtSize(orm);
  const profiles = permissionProfileService(orm, { customFields });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrEdit] });
  await settings.updateCustomField(ADMIN, { id: medium.fieldId, active: false });

  await profiles.saveProfile(ADMIN, {
    key: hr.key,
    updatedAt: hr.updatedAt,
    label: "HR",
    grants: [hrEdit],
  });

  await settings.updateCustomField(ADMIN, { id: medium.fieldId, active: true });
  const ctx = await holding(orm, alice.id, ["EMPLOYEE", hr.key]);
  await employees.updateEmployee(ctx, { id: bob.id, fields: [medium] });
  expect(await sizeOf(customFields, bob.id)).toBe("m");
});

test("removes a deleted field from every stored profile grant", async ({ orm }) => {
  const { customFields, settings } = await withTShirtSize(orm);
  const profiles = permissionProfileService(orm, { customFields });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrEdit] });

  await settings.deleteCustomField(ADMIN, { id: medium.fieldId });

  const stored = (await profiles.readProfiles(ADMIN)).find(({ key }) => key === hr.key)!;
  expect(stored.grants).toMatchObject([{ fields: ["jobTitle"] }]);
});

test("a field created again with a deleted field's label reaches no holder of the old grant", async ({
  orm,
  seed,
}) => {
  const alice = await seed.employee({ firstName: "Alice" });
  const bob = await seed.employee({ firstName: "Bob" });
  const { customFields, settings, employees } = await withTShirtSize(orm);
  const profiles = permissionProfileService(orm, { customFields });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrEdit] });
  await settings.deleteCustomField(ADMIN, { id: medium.fieldId });

  await settings.createCustomField(ADMIN, tShirtSize);

  const ctx = await holding(orm, alice.id, ["EMPLOYEE", hr.key]);
  await expect(
    employees.updateEmployee(ctx, { id: bob.id, fields: [medium] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change some of these fields.",
  });
});

const editor: Grant = {
  key: "custom.editor",
  object: "employee",
  actions: ["read", "update"],
  scope: "all",
};

const medium = { fieldId: "custom.tShirtSize", valueJson: "m" };

const tShirtSize = {
  recordType: "employee",
  type: "choice" as const,
  label: "T-shirt size",
  options: [{ label: "S" }, { label: "M" }, { label: "L" }],
};

/** HR's grant: Edit on every person's job title and T-shirt size. */
const hrEdit = {
  object: "employee" as const,
  actions: ["read" as const, "update" as const],
  scope: "all" as const,
  fields: ["jobTitle", "custom.tShirtSize"],
};

async function withTShirtSize(orm: Orm) {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  await settings.createCustomField(ADMIN, tShirtSize);
  return { customFields, settings, employees: employeeServices(orm, { customFields }) };
}

async function sizeOf(
  customFields: Awaited<ReturnType<typeof loadedExampleFields>>,
  employeeId: string,
) {
  const values = (await customFields.readValues(ADMIN, "employee", [employeeId])).get(employeeId)!;
  return values.find(({ field }) => field.id === "custom.tShirtSize")?.value;
}

/** A signed-in employee holding these profiles as stored now; grants load per request. */
async function holding(orm: Orm, employeeId: string, profiles: string[]) {
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  return signedIn(orm, { employeeId, profiles, definitions });
}
