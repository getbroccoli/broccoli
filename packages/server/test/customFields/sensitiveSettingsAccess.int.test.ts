import {
  actingAs,
  customFieldSettingsService,
  customFieldsService,
  permissionProfileService,
} from "@getbroccoli/api/testing";
import { assetRecordType } from "@getbroccoli/module-example";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type ProfileDefinition } from "@getbroccoli/sdk/security";

import { ADMIN, expect, loadedExampleFields, signedIn, test } from "#test/support";

test("lists People's permission object and none for tasks", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  const records = await settings.listCustomFieldRecords(ADMIN);

  const permissionObjectOf = (key: string) =>
    records.find(({ recordType }) => recordType === key)?.permissionObject;
  expect(permissionObjectOf("employee")).toBe("employee");
  expect(permissionObjectOf("task")).toBeNull();
});

test("refuses a sensitive field on tasks", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  await expect(
    settings.createCustomField(ADMIN, { ...customer, sensitive: true }),
  ).rejects.toMatchObject(sensitiveNotAllowed);
});

test("refuses making a task field sensitive", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id } = await settings.createCustomField(ADMIN, customer);

  await expect(settings.updateCustomField(ADMIN, { id, sensitive: true })).rejects.toMatchObject(
    sensitiveNotAllowed,
  );
});

test("refuses a sensitive field on assets", async ({ orm }) => {
  const customFields = customFieldsService(orm, [], { [ASSET]: assetRecordType(orm) });
  await customFields.load();
  const settings = customFieldSettingsService(orm, customFields);

  await expect(
    settings.createCustomField(ADMIN, { ...customer, recordType: ASSET, sensitive: true }),
  ).rejects.toMatchObject(sensitiveNotAllowed);
});

test.for(["createCustomField", "updateCustomField"])(
  "refuses %s sending sensitive from a caller with workspace settings only",
  async (operation, { orm, seed }) => {
    const { id: employeeId } = await seed.employee();
    const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
    const { id } = await settings.createCustomField(ADMIN, salaryBand);
    const ctx = signedIn(orm, {
      employeeId,
      profiles: ["EMPLOYEE", SETTINGS_EDITOR],
      definitions: { ...PERMISSION_PROFILES, [SETTINGS_EDITOR]: settingsEditor },
    });
    const calls = {
      createCustomField: () => settings.createCustomField(ctx, { ...badge, sensitive: true }),
      updateCustomField: () => settings.updateCustomField(ctx, { id, sensitive: true }),
    };

    await expect(calls[operation as keyof typeof calls]()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only admins can do this.",
    });
  },
);

test.for(["createCustomField", "updateCustomField"])(
  "refuses %s sending sensitive while acting as someone",
  async (operation, { orm, seed }) => {
    const { id: employeeId } = await seed.employee();
    const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
    const { id } = await settings.createCustomField(ADMIN, salaryBand);
    const ctx = actingAs(orm, { actor: ADMIN, employeeId, profiles: ["EMPLOYEE", "ADMIN"] });
    const calls = {
      createCustomField: () => settings.createCustomField(ctx, { ...badge, sensitive: true }),
      updateCustomField: () => settings.updateCustomField(ctx, { id, sensitive: true }),
    };

    await expect(calls[operation as keyof typeof calls]()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Stop acting as someone else to do this.",
    });
  },
);

test("turns a field ordinary once a deactivated profile no longer names it", async ({ orm }) => {
  const { settings, id } = await salaryBandForFormerHr(orm);

  const ordinary = await settings.updateCustomField(ADMIN, { id, sensitive: false });

  expect(ordinary.sensitive).toBe(false);
});

test("deletes a field once a deactivated profile no longer names it", async ({ orm }) => {
  const { settings, id } = await salaryBandForFormerHr(orm);

  const deleted = await settings.deleteCustomField(ADMIN, { id });

  expect(deleted).toEqual({ deletedId: id });
});

const salaryBand = { recordType: "employee", type: "text" as const, label: "Salary band" };

const badge = { recordType: "employee", type: "text" as const, label: "Badge colour" };

const customer = { recordType: "task", type: "text" as const, label: "Customer" };

const sensitiveNotAllowed = {
  code: "INVALID_INPUT",
  fieldErrors: [{ field: "sensitive", code: "not_allowed" }],
};

/** A custom profile that may change Settings fields and nothing about permissions. */
const SETTINGS_EDITOR = "custom.SETTINGS_EDITOR";
const settingsEditor: ProfileDefinition = {
  builtIn: false,
  grants: [],
  operations: ["MANAGE_WORKSPACE"],
};

/** The example module's assets, a record type with a record port. */
const ASSET = "acme.example.Asset";

/** HR's grant: View and Edit on every person, naming the sensitive field. */
function hrGrant(fieldId: string) {
  return {
    object: "employee" as const,
    actions: ["read" as const, "update" as const],
    scope: "all" as const,
    fields: "*" as const,
    sensitiveFields: [fieldId],
  };
}

/** A sensitive "Salary band" that HR named, then HR deactivated and saved without the field. */
async function salaryBandForFormerHr(orm: Orm) {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const profiles = permissionProfileService(orm, { customFields });
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrGrant(id)] });
  const inactive = await profiles.setProfileActive(ADMIN, {
    key: hr.key,
    active: false,
    updatedAt: hr.updatedAt,
  });
  await profiles.saveProfile(ADMIN, {
    key: hr.key,
    updatedAt: inactive.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["read", "update"], scope: "all", fields: "*" }],
  });
  return { settings, id };
}
