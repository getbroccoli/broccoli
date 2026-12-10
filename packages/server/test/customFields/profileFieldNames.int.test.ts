import {
  customFieldSettingsService,
  employeeServices,
  permissionProfileService,
  readProfileDefinitions,
} from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  adminWith,
  expect,
  loadedExampleFields,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

test("saves again a profile whose View names an inactive sensitive field", async ({ orm }) => {
  const { settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrView(id)] });
  await settings.updateCustomField(ADMIN, { id, active: false });

  const saved = await profiles.saveProfile(ADMIN, {
    key: hr.key,
    updatedAt: hr.updatedAt,
    label: "HR",
    grants: [hrView(id)],
  });

  expect(saved.grants).toMatchObject([{ sensitiveFields: [id] }]);
});

test("an inactive sensitive field stays unreadable to the profile naming it", async ({
  orm,
  seed,
}) => {
  const { customFields, settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, { ...salaryBand, sensitive: true });
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [hrView(id)] });
  const { alice, bob } = await aliceAndBob(orm, seed, hr.key);
  const writer = adminWith(orm, {
    key: "test.salaryBand",
    ...hrView(id),
    actions: ["read", "update"],
    fields: [],
  });
  await employeeServices(orm, { customFields }).updateEmployee(writer, {
    id: bob,
    fields: [{ fieldId: id, valueJson: "B3" }],
  });

  const readBy = async () =>
    (await customFields.readValues(alice, "employee", [bob]))
      .get(bob)
      ?.map(({ field }) => field.id);
  expect(await readBy()).toContain(id);

  await settings.updateCustomField(ADMIN, { id, active: false });

  expect(await readBy()).not.toContain(id);
});

test("keeps a grant's View when a deleted field was the only one its Edit named", async ({
  orm,
}) => {
  const { settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, badgeNumber);
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [viewAndEdit(id)] });

  await settings.deleteCustomField(ADMIN, { id });

  expect(await storedGrants(profiles, hr.key)).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
});

test("drops an Edit-only grant whose last named field is deleted", async ({ orm }) => {
  const { settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, badgeNumber);
  const hr = await profiles.createProfile(ADMIN, {
    label: "HR",
    grants: [{ object: "employee", actions: ["update"], scope: "all", fields: [id] }],
  });

  await settings.deleteCustomField(ADMIN, { id });

  expect(await storedGrants(profiles, hr.key)).toEqual([]);
});

test("adds a history line to a profile whose grants lose a deleted field", async ({ orm }) => {
  const { settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, badgeNumber);
  const hr = await profiles.createProfile(ADMIN, { label: "HR", grants: [viewAndEdit(id)] });

  await settings.deleteCustomField(ADMIN, { id });

  const history = await profiles.readProfileHistory(ADMIN, { key: hr.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["UPDATED", "CREATED"]);
  expect(history.edges[0]!.node.changes).toEqual([
    {
      field: "grants",
      oldValue: "View, Edit employee (all): custom.badgeNumber",
      newValue: "View employee (all)",
    },
  ]);
});

test("adds no history line to a profile that did not name the deleted field", async ({ orm }) => {
  const { settings, profiles } = await services(orm);
  const { id } = await settings.createCustomField(ADMIN, badgeNumber);
  await profiles.createProfile(ADMIN, { label: "HR", grants: [viewAndEdit(id)] });
  const payroll = await profiles.createProfile(ADMIN, {
    label: "Payroll",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });

  await settings.deleteCustomField(ADMIN, { id });

  const history = await profiles.readProfileHistory(ADMIN, { key: payroll.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});

const salaryBand = { recordType: "employee", type: "text" as const, label: "Salary band" };

const badgeNumber = { recordType: "employee", type: "text" as const, label: "Badge number" };

/** View on every person, naming the sensitive field. */
function hrView(fieldId: string) {
  return {
    object: "employee" as const,
    actions: ["read" as const],
    scope: "all" as const,
    sensitiveFields: [fieldId],
  };
}

/** View and Edit on every person, Edit limited to one field, as an API or agent save makes it. */
function viewAndEdit(fieldId: string) {
  return {
    object: "employee" as const,
    actions: ["read" as const, "update" as const],
    scope: "all" as const,
    fields: [fieldId],
  };
}

async function services(orm: Orm) {
  const customFields = await loadedExampleFields(orm);
  return {
    customFields,
    settings: customFieldSettingsService(orm, customFields),
    profiles: permissionProfileService(orm, { customFields }),
  };
}

/** The profile's stored grants without their generated keys. */
async function storedGrants(profiles: ReturnType<typeof permissionProfileService>, key: string) {
  const profile = (await profiles.readProfiles(ADMIN)).find((stored) => stored.key === key)!;
  return profile.grants.map(({ object, actions, scope, fields, sensitiveFields }) => ({
    object,
    actions,
    scope,
    fields,
    sensitiveFields,
  }));
}

/** Alice holding Employee and this profile, and Bob's id. */
async function aliceAndBob(orm: Orm, seed: TestSeed, profileKey: string) {
  const alice = await seed.employee({ firstName: "Alice" });
  const bob = await seed.employee({ firstName: "Bob" });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const profiles = ["EMPLOYEE", profileKey];
  return { alice: signedIn(orm, { employeeId: alice.id, profiles, definitions }), bob: bob.id };
}
