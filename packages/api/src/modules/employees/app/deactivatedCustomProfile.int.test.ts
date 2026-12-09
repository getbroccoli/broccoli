import {
  ADMIN,
  employeeServices,
  expect,
  OWNER,
  permissionProfileService,
  test,
} from "#test/support";

test("shows a holder their deactivated custom profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "Old HR", active: false });
  const user = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ userId: user.id });

  expect(await employeeServices(orm).readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", key]]]),
  );
});

test("lists a deactivated custom profile with its label", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({
    label: "Old HR",
    description: "People team",
    active: false,
  });

  expect(await employeeServices(orm).readModuleProfiles(ADMIN)).toContainEqual({
    id: key,
    label: "Old HR",
    description: "People team",
  });
});

test("removes a holder's deactivated custom profile when their set leaves it out", async ({
  orm,
  seed,
}) => {
  const { key, updatedAt } = await seed.permissionProfile({ label: "Old HR", active: false });
  const user = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: [] });

  // Activated again, it shows whether she still holds it.
  await permissionProfileService(orm).setProfileActive(ADMIN, { key, active: true, updatedAt });
  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE"]]]),
  );
});

test("keeps a holder's deactivated custom profile sent back, recording no change", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ label: "Old HR", active: false });
  const user = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.setPermissionProfiles(ADMIN, {
    id: ana.id,
    profiles: [key],
  });

  expect(historyLine).toBeNull();
  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", key]]]),
  );
});

test("refuses giving a deactivated custom profile to someone without it", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "Old HR", active: false });
  const user = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm).setPermissionProfiles(ADMIN, { id: ana.id, profiles: [key] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});
