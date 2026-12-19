import { customFieldSettingsService, employeeServices } from "@getbroccoli/api/testing";

import { ADMIN, EXAMPLE_FIELDS, expect, loadedExampleFields, test } from "#test/support";

test("serves a Settings field's rule, so it shows only when Right to work is Visa", async ({
  orm,
}) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id: rightToWork } = await settings.createCustomField(ADMIN, rightToWorkInput);

  const { id } = await settings.createCustomField(ADMIN, {
    ...visaExpiryInput,
    shownWhen: { field: rightToWork, values: ["visa"] },
  });

  expect(servedRule(customFields, id)).toEqual({ field: rightToWork, values: ["visa"] });
});

test("refuses a rule naming a field that is not a choice or link", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));

  await expect(
    settings.createCustomField(ADMIN, {
      ...visaExpiryInput,
      shownWhen: { field: "startDate", values: ["2027-01-01"] },
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "shownWhen", code: "invalid" }],
  });
});

test("shows a field always again once its rule is cleared", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id: rightToWork } = await settings.createCustomField(ADMIN, rightToWorkInput);
  const { id } = await settings.createCustomField(ADMIN, {
    ...visaExpiryInput,
    shownWhen: { field: rightToWork, values: ["visa"] },
  });

  await settings.updateCustomField(ADMIN, { id, shownWhen: null });

  expect(servedRule(customFields, id)).toBeUndefined();
});

test("drops the rules naming a deleted Settings field, so one added again in its place decides nothing", async ({
  orm,
}) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id: rightToWork } = await settings.createCustomField(ADMIN, rightToWorkInput);
  const { id } = await settings.createCustomField(ADMIN, {
    ...visaExpiryInput,
    shownWhen: { field: rightToWork, values: ["visa"] },
  });

  await settings.deleteCustomField(ADMIN, { id: rightToWork });
  await settings.createCustomField(ADMIN, rightToWorkInput);

  expect(servedRule(customFields, id)).toBeUndefined();
});

test("keeps a hidden field's value and takes a write to it", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id: rightToWork } = await settings.createCustomField(ADMIN, rightToWorkInput);
  const { id } = await settings.createCustomField(ADMIN, {
    ...visaExpiryInput,
    shownWhen: { field: rightToWork, values: ["visa"] },
  });
  const employees = employeeServices(orm, { customFields });

  await employees.updateEmployee(ADMIN, {
    id: employeeId,
    fields: [
      { fieldId: rightToWork, valueJson: "british" },
      { fieldId: id, valueJson: "2027-03-31" },
    ],
  });

  const values = (await customFields.readValues(ADMIN, "employee", [employeeId])).get(employeeId)!;
  expect(values.find(({ field }) => field.id === id)?.value).toBe("2027-03-31");
});

test("serves a module field always when its rule names a field the record type lacks", async ({
  orm,
}) => {
  const visaExpiry = {
    id: "example.visaExpiry",
    on: "Employee",
    type: "date" as const,
    label: "Visa expiry",
    position: 90,
    shownWhen: { field: "example.rightToWork", values: ["visa"] },
  };

  const customFields = await loadedExampleFields(orm, [...EXAMPLE_FIELDS, visaExpiry]);

  expect(servedRule(customFields, "example.visaExpiry")).toBeUndefined();
});

const rightToWorkInput = {
  recordType: "employee",
  type: "choice" as const,
  label: "Right to work",
  options: [{ label: "British" }, { label: "Visa" }],
};

const visaExpiryInput = { recordType: "employee", type: "date" as const, label: "Visa expiry" };

function servedRule(customFields: Awaited<ReturnType<typeof loadedExampleFields>>, id: string) {
  return customFields.activeFields("employee").find((field) => field.id === id)?.shownWhen;
}
