import { sql } from "drizzle-orm";
import {
  customFieldSettingsService,
  employeeRecordType,
  employeeServices,
  eventProcess,
  permissionProfileService,
  readProfileDefinitions,
  recordsHandle,
  seedProcess,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  adminWith,
  expect,
  loadedExampleFields,
  OWNER,
  renewalTrigger,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("turns a field without values sensitive and back", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id } = await settings.createCustomField(ADMIN, salaryBand);

  const sensitive = await settings.updateCustomField(ADMIN, { id, sensitive: true });
  const ordinary = await settings.updateCustomField(ADMIN, { id, sensitive: false });

  expect(sensitive.sensitive).toBe(true);
  expect(ordinary.sensitive).toBe(false);
});

test("refuses to turn a field with a value back to ordinary", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  const writer = adminWith(orm, { key: "test.salaryBand", ...hrGrant(id) });
  await employeeServices(orm, { customFields }).updateEmployee(writer, {
    id: employeeId,
    fields: [{ fieldId: id, valueJson: "B3" }],
  });

  await expect(settings.updateCustomField(ADMIN, { id, sensitive: false })).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Records or their history hold values of this field, so it stays sensitive.",
  });
});

test("refuses to turn a field ordinary while a profile names it", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  await permissionProfileService(orm, { customFields }).createProfile(ADMIN, {
    label: "HR",
    grants: [hrGrant(id)],
  });

  await expect(settings.updateCustomField(ADMIN, { id, sensitive: false })).rejects.toMatchObject(
    hrStillNames,
  );
});

test("refuses to delete a sensitive field a profile names", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  await permissionProfileService(orm, { customFields }).createProfile(ADMIN, {
    label: "HR",
    grants: [hrGrant(id)],
  });

  await expect(settings.deleteCustomField(ADMIN, { id })).rejects.toMatchObject(hrStillNames);
});

test("refuses to make a field sensitive while a process uses it", async ({ orm }) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id } = await settings.createCustomField(ADMIN, contractRenewal);
  const { key } = await seedProcess(orm, {
    key: "follow_up",
    definition: {
      ...eventProcess("employees.added"),
      trigger: { ...renewalTrigger, dateField: id },
    },
    turnedOn: false,
  });

  await expect(settings.updateCustomField(ADMIN, { id, sensitive: true })).rejects.toMatchObject({
    code: "CONFLICT",
    message: `Process ${key} uses this field, so it can't be sensitive.`,
  });
});

test("refuses to make a field sensitive while a stored grant already names it", async ({
  orm,
  seed,
}) => {
  const settings = customFieldSettingsService(orm, await loadedExampleFields(orm));
  const { id } = await settings.createCustomField(ADMIN, salaryBand);
  await seed.permissionProfile({ label: "HR", grants: [hrGrant(id)] });

  await expect(settings.updateCustomField(ADMIN, { id, sensitive: true })).rejects.toMatchObject(
    hrStillNames,
  );
});

test("refuses to create a sensitive field whose id a stored grant already names", async ({
  orm,
  seed,
}) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  await seed.permissionProfile({ label: "HR", grants: [hrGrant("custom.salaryBand")] });
  const stored = await storedDefinitions(orm);

  await expect(
    settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true }),
  ).rejects.toMatchObject(hrStillNames);

  expect(await storedDefinitions(orm)).toEqual(stored);
  expect(customFields.activeFields("employee").map((field) => field.id)).not.toContain(
    "custom.salaryBand",
  );
});

test("stores nothing after a refused sensitive change", async ({ orm }) => {
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  await permissionProfileService(orm, { customFields }).createProfile(ADMIN, {
    label: "HR",
    grants: [hrGrant(id)],
  });
  const stored = await storedDefinitions(orm);

  await expect(
    settings.updateCustomField(ADMIN, { id, label: "Band", sensitive: false }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect(await storedDefinitions(orm)).toEqual(stored);
  const served = customFields.activeFields("employee").find((field) => field.id === id);
  expect(served).toMatchObject({ label: "Salary band", sensitive: true });
});

test("shows the field on a panel to a profile naming it, not to Employee", async ({
  orm,
  seed,
}) => {
  const { customFields, id, alice, bob, carol } = await salaryBandForHr(orm, seed);

  const seenByAlice = await customFields.readValues(alice.ctx, "employee", [bob.id]);
  const seenByCarol = await customFields.readValues(carol.ctx, "employee", [bob.id]);

  expect(valueOf(seenByAlice.get(bob.id), id)).toBe("B3");
  expect(idsOf(seenByCarol.get(bob.id))).not.toContain(id);
});

test("a person still reads the field on their own record", async ({ orm, seed }) => {
  const { customFields, id, bob } = await salaryBandForHr(orm, seed);

  const values = await customFields.readValues(bob.ctx, "employee", [bob.id]);

  expect(valueOf(values.get(bob.id), id)).toBe("B3");
});

test("lists the field for HR and not for Bob", async ({ orm, seed }) => {
  const { customFields, id, alice, bob } = await salaryBandForHr(orm, seed);

  const listedFor = async (ctx: typeof alice.ctx) =>
    (
      await customFields.readableCustomFields(
        ctx,
        "employee",
        await ctx.recordScope("employee", "read"),
      )
    ).map((field) => field.id);

  expect(await listedFor(alice.ctx)).toContain(id);
  expect(await listedFor(bob.ctx)).not.toContain(id);
});

test("refuses Bob a filter on the field", async ({ orm, seed }) => {
  const { employees, id, bob } = await salaryBandForHr(orm, seed);

  await expect(
    employees.listEmployees(bob.ctx, { filter: { fields: [{ field: id, equalsJson: "B3" }] } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: `filter.${id}`, code: "not_filterable" }],
  });
});

test("refuses Bob a sort on the field", async ({ orm, seed }) => {
  const { employees, id, bob } = await salaryBandForHr(orm, seed);

  await expect(
    employees.listEmployees(bob.ctx, { orderBy: { field: "CUSTOM_FIELD", customFieldId: id } }),
  ).rejects.toMatchObject(notFound("orderBy.customFieldId"));
});

test("hides the field's history values from an employee without the grant", async ({
  orm,
  seed,
}) => {
  const { customFields, id, bob, carol } = await salaryBandForHr(orm, seed);
  const records = recordsHandle(orm, customFields.addTo({ employee: employeeRecordType(orm) }));

  const page = await records.readHistory(carol.ctx, "employee", bob.id, { first: 1 });

  expect(page.edges).toMatchObject([{ node: { changes: [hiddenChange(id)] } }]);
});

test("refuses Bob a write to the field", async ({ orm, seed }) => {
  const { employees, id, bob } = await salaryBandForHr(orm, seed);

  await expect(
    employees.updateEmployee(bob.ctx, { id: bob.id, fields: [{ fieldId: id, valueJson: "A1" }] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You cannot change some of these fields.",
    fieldErrors: [{ field: id, code: "not_allowed" }],
  });
});

test("a field made sensitive later hides its old values and history from an employee", async ({
  orm,
  seed,
}) => {
  const bob = await seed.employee({ firstName: "Bob" });
  const carol = await seed.employee({ firstName: "Carol" });
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const { id } = await settings.createCustomField(ADMIN, salaryBand);
  await employeeServices(orm, { customFields }).updateEmployee(ADMIN, {
    id: bob.id,
    fields: [{ fieldId: id, valueJson: "B3" }],
  });
  const ctx = signedIn(orm, { employeeId: carol.id, profiles: ["EMPLOYEE"] });

  await settings.updateCustomField(ADMIN, { id, sensitive: true });

  const values = await customFields.readValues(ctx, "employee", [bob.id]);
  expect(idsOf(values.get(bob.id))).not.toContain(id);
  const records = recordsHandle(orm, customFields.addTo({ employee: employeeRecordType(orm) }));
  const page = await records.readHistory(ctx, "employee", bob.id, { first: 1 });
  expect(page.edges).toMatchObject([{ node: { changes: [hiddenChange(id)] } }]);
});

test("Admin's All fields does not reach the field", async ({ orm, seed }) => {
  const { customFields, id, bob } = await salaryBandForHr(orm, seed);

  const values = await customFields.readValues(ADMIN, "employee", [bob.id]);

  expect(idsOf(values.get(bob.id))).not.toContain(id);
});

test("the owner does not see the field without a profile naming it", async ({ orm, seed }) => {
  const { customFields, id, bob } = await salaryBandForHr(orm, seed);

  const values = await customFields.readValues(OWNER, "employee", [bob.id]);

  expect(idsOf(values.get(bob.id))).not.toContain(id);
});

test("a profile that loses the field stops seeing it at once", async ({ orm, seed }) => {
  const { customFields, profiles, id, hr, alice, bob } = await salaryBandForHr(orm, seed);

  await profiles.saveProfile(ADMIN, {
    key: hr.key,
    updatedAt: hr.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["read", "update"], scope: "all", fields: "*" }],
  });

  const ctx = await holding(orm, alice.id, ["EMPLOYEE", hr.key]);
  const values = await customFields.readValues(ctx, "employee", [bob.id]);
  expect(idsOf(values.get(bob.id))).not.toContain(id);
});

const salaryBand = { recordType: "employee", type: "text" as const, label: "Salary band" };

const contractRenewal = {
  recordType: "employee",
  type: "date" as const,
  label: "Contract renewal",
};

const hrStillNames = {
  code: "CONFLICT",
  message: "Profile HR still names this field. Untick it under Who sees it first.",
};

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

/**
 * A sensitive "Salary band" on People that HR names, Alice holding HR, Bob and Carol holding
 * Employee only, with Alice's "B3" on Bob.
 */
async function salaryBandForHr(orm: Orm, seed: TestSeed) {
  const aliceRow = await seed.employee({ firstName: "Alice" });
  const bobRow = await seed.employee({ firstName: "Bob" });
  const carolRow = await seed.employee({ firstName: "Carol" });
  const customFields = await loadedExampleFields(orm);
  const settings = customFieldSettingsService(orm, customFields);
  const profiles = permissionProfileService(orm, { customFields });
  const employees = employeeServices(orm, { customFields });
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrGrant(id)] });
  const alice = { id: aliceRow.id, ctx: await holding(orm, aliceRow.id, ["EMPLOYEE", hr.key]) };
  const bob = { id: bobRow.id, ctx: await holding(orm, bobRow.id, ["EMPLOYEE"]) };
  const carol = { ctx: await holding(orm, carolRow.id, ["EMPLOYEE"]) };
  await employees.updateEmployee(alice.ctx, {
    id: bob.id,
    fields: [{ fieldId: id, valueJson: "B3" }],
  });
  return { customFields, profiles, employees, id, hr, alice, bob, carol };
}

/** A signed-in employee holding these profiles as stored now; grants load per request. */
async function holding(orm: Orm, employeeId: string, profiles: string[]) {
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  return signedIn(orm, { employeeId, profiles, definitions });
}

function idsOf(values: readonly { field: { id: string } }[] | undefined) {
  return (values ?? []).map(({ field }) => field.id);
}

function valueOf(
  values: readonly { field: { id: string }; value: unknown }[] | undefined,
  id: string,
) {
  return values?.find(({ field }) => field.id === id)?.value;
}

function hiddenChange(fieldId: string) {
  return {
    field: `fields.${fieldId}`,
    oldHidden: true,
    newHidden: true,
    oldValue: null,
    newValue: null,
  };
}

function notFound(field: string) {
  return { code: "INVALID_INPUT", fieldErrors: [{ field, code: "not_found" }] };
}

async function storedDefinitions(orm: Orm) {
  return (await orm.execute(sql`select definition from custom_field_definitions order by field_id`))
    .rows;
}
