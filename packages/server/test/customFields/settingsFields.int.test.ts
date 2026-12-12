import { sql } from "drizzle-orm";
import {
  assembleProfiles,
  createRecordHistoryService,
  customFieldSettingsService,
  employeeServices,
  eventProcess,
  seedProcess,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

import { ADMIN, expect, loadedExampleFields, renewalTrigger, signedIn, test } from "#test/support";

test("serves a Settings field after a restart", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  await settings.createCustomField(ADMIN, tShirtSize);

  const restarted = await loadedExampleFields(orm);

  expect(activeIds(restarted)).toContain("custom.tShirtSize");
});

test("knows an inactive Settings field after a restart but does not serve it", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id } = await settings.createCustomField(ADMIN, tShirtSize);
  await settings.updateCustomField(ADMIN, { id, active: false });

  const restarted = await loadedExampleFields(orm);

  expect(activeIds(restarted)).not.toContain(id);
  const records = await customFieldSettingsService(orm, restarted).listCustomFieldRecords(ADMIN);
  const employee = records.find(({ recordType }) => recordType === "employee")!;
  expect(employee.fields).toContainEqual(expect.objectContaining({ id, active: false }));
});

test("serves a created field without a restart, and an admin sets it", async ({ orm, seed }) => {
  const { id } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);

  await settings.createCustomField(ADMIN, tShirtSize);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id,
    fields: [{ fieldId: "custom.tShirtSize", valueJson: "m" }],
  });

  expect(activeIds(customFields)).toContain("custom.tShirtSize");
  const values = (await customFields.readValues(ADMIN, "employee", [id])).get(id)!;
  expect(values.find(({ field }) => field.id === "custom.tShirtSize")?.value).toBe("m");
});

test("stores a Settings field as an ordinary field of the custom module", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  await settings.createCustomField(ADMIN, tShirtSize);

  const { rows } = await orm.execute(
    sql`select field_id, module_id, record_type, definition from custom_field_definitions where field_id = 'custom.tShirtSize'`,
  );
  expect(rows).toEqual([
    {
      field_id: "custom.tShirtSize",
      module_id: "custom",
      record_type: "employee",
      definition: {
        id: "custom.tShirtSize",
        on: "employee",
        type: "choice",
        label: "T-shirt size",
        position: 70,
        inList: true,
        sensitive: false,
        active: true,
        options: [
          { id: "s", label: "S", position: 1, active: true },
          { id: "m", label: "M", position: 2, active: true },
          { id: "l", label: "L", position: 3, active: true },
        ],
      },
    },
  ]);
});

test("keeps a field active while a published process uses it", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, contractRenewal);
  const { key } = await seedProcess(orm, {
    key: "follow_up",
    definition: {
      ...eventProcess("employees.added"),
      trigger: { ...renewalTrigger, dateField: id },
    },
    turnedOn: false,
  });

  await expect(settings.updateCustomField(ADMIN, { id, active: false })).rejects.toMatchObject({
    code: "CONFLICT",
    message: `This field must stay active while process ${key} uses it.`,
  });

  expect(activeIds(customFields)).toContain(id);
});

test("stores nothing and serves the same fields after a refused change", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, contractRenewal);
  await seedProcess(orm, {
    key: "follow_up",
    definition: {
      ...eventProcess("employees.added"),
      trigger: { ...renewalTrigger, dateField: id },
    },
    turnedOn: false,
  });
  const stored = await storedDefinitions(orm);

  await expect(
    settings.updateCustomField(ADMIN, { id, label: "Renewal", active: false }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect(await storedDefinitions(orm)).toEqual(stored);
  const served = customFields.activeFields("employee").find((field) => field.id === id);
  expect(served).toMatchObject({ label: "Contract renewal", active: true });
});

test("refuses to delete a field a record holds a value of", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, tShirtSize);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: employeeId,
    fields: [{ fieldId: id, valueJson: "m" }],
  });

  await expect(settings.deleteCustomField(ADMIN, { id })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Records or their history hold values of this field. Make it inactive instead.",
  });

  expect(activeIds(customFields)).toContain(id);
});

test("refuses to delete a field only history holds a value of", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, tShirtSize);
  const employees = employeeServices(orm, { customFields });
  await employees.updateEmployee(ADMIN, {
    id: employeeId,
    fields: [{ fieldId: id, valueJson: "m" }],
  });
  await employees.updateEmployee(ADMIN, {
    id: employeeId,
    fields: [{ fieldId: id, valueJson: null }],
  });

  await expect(settings.deleteCustomField(ADMIN, { id })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Records or their history hold values of this field. Make it inactive instead.",
  });
});

test("deletes a field nothing has used", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, tShirtSize);

  const deleted = await settings.deleteCustomField(ADMIN, { id });

  expect(deleted).toEqual({ deletedId: id });
  expect(activeIds(customFields)).not.toContain(id);
  const { rows } = await orm.execute(
    sql`select field_id from custom_field_definitions where field_id = ${id}`,
  );
  expect(rows).toEqual([]);
});

test("refuses an option label with a null character as invalid input", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  await expect(
    settings.createCustomField(ADMIN, { ...tShirtSize, options: [{ label: "a\u0000b" }] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "options", code: "invalid" }],
  });
});

test("lets one of two concurrent creates with one label take it", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);

  const results = await Promise.allSettled([
    settings.createCustomField(ADMIN, tShirtSize),
    settings.createCustomField(ADMIN, tShirtSize),
  ]);

  expect(results.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "INVALID_INPUT", fieldErrors: [{ field: "label", code: "taken" }] },
  });
  expect(activeIds(customFields).filter((id) => id.startsWith("custom."))).toEqual([
    "custom.tShirtSize",
  ]);
});

test("refuses an update that leaves out an option", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id, options } = await settings.createCustomField(ADMIN, tShirtSize);

  await expect(
    settings.updateCustomField(ADMIN, {
      id,
      options: options.filter(({ id }) => id !== "m").map(({ id, label }) => ({ id, label })),
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "options", code: "removed" }],
  });
});

test("names a new option after its label beside the existing ones", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id, options } = await settings.createCustomField(ADMIN, tShirtSize);

  const updated = await settings.updateCustomField(ADMIN, {
    id,
    options: [...options.map(({ id, label }) => ({ id, label })), { label: "Extra large" }],
  });

  expect(updated.options.map(({ id }) => id)).toEqual(["s", "m", "l", "extraLarge"]);
});

test.for(["listCustomFieldRecords", "createCustomField", "updateCustomField", "deleteCustomField"])(
  "refuses %s to an employee who is not an admin",
  async (operation, { orm, seed }) => {
    const { id: employeeId } = await seed.employee();
    const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
    const { id } = await settings.createCustomField(ADMIN, tShirtSize);
    const ctx = signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] });
    const calls = {
      listCustomFieldRecords: () => settings.listCustomFieldRecords(ctx),
      createCustomField: () => settings.createCustomField(ctx, contractRenewal),
      updateCustomField: () => settings.updateCustomField(ctx, { id, label: "Size" }),
      deleteCustomField: () => settings.deleteCustomField(ctx, { id }),
    };

    await expect(calls[operation as keyof typeof calls]()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only admins can do this.",
    });
  },
);

test("refuses a module grant naming a Settings field", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  await customFieldSettingsService(orm, customFields).createCustomField(ADMIN, tShirtSize);
  const grant: ModuleGrant = {
    profile: "EMPLOYEE",
    key: "example.x",
    object: "employee",
    actions: ["read", "update"],
    scope: "all",
    fields: ["custom.tShirtSize"],
  };

  expect(() =>
    assembleProfiles([{ id: "example", grants: [grant] }], customFields.grantableFields()),
  ).toThrow(
    new Error(
      "Module example: grant example.x names field custom.tShirtSize, which is not one of its own ordinary fields on employee.",
    ),
  );
});

test("keeps a Settings field's history, so open tabs learn of its changes", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  const { id } = await settings.createCustomField(ADMIN, tShirtSize);
  await settings.updateCustomField(ADMIN, { id, label: "Shirt size" });
  await settings.deleteCustomField(ADMIN, { id });

  const { edges } = await createRecordHistoryService().read(orm, "custom_field", id, {});
  expect(edges.map(({ node }) => node.operation)).toEqual(["DELETED", "UPDATED", "CREATED"]);
  expect(edges[1]!.node.changes).toEqual([
    { field: "label", oldValue: "T-shirt size", newValue: "Shirt size" },
  ]);
});

const tShirtSize = {
  recordType: "employee",
  type: "choice" as const,
  label: "T-shirt size",
  inList: true,
  options: [{ label: "S" }, { label: "M" }, { label: "L" }],
};

const contractRenewal = {
  recordType: "employee",
  type: "date" as const,
  label: "Contract renewal",
};

function activeIds(customFields: Awaited<ReturnType<typeof loadedExampleFields>>) {
  return customFields.activeFields("employee").map(({ id }) => id);
}

async function storedDefinitions(orm: Orm) {
  return (await orm.execute(sql`select definition from custom_field_definitions order by field_id`))
    .rows;
}
