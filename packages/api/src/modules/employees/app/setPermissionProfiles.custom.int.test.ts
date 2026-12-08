import {
  ADMIN,
  EMPLOYEE,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  OWNER,
  test,
} from "#test/support";

test("gives a stored custom profile and reads it back after EMPLOYEE", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });

  await employeeServices(orm).setPermissionProfiles(ADMIN, { id: employee.id, profiles: [key] });

  expect(await employeeServices(orm).readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE", key]]]),
  );
});

test("gives a module profile whose namespace starts with custom", async ({ orm, seed }) => {
  const key = "custom.fleet.DISPATCHER";
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm, {
    profiles: { ...EXAMPLE_PROFILES, [key]: EXAMPLE_PROFILES["example.DISPATCHER"] },
  });

  await employees.setPermissionProfiles(ADMIN, { id: employee.id, profiles: [key] });

  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE", key]]]),
  );
});

test("still refuses a key no profile has", async ({ orm, seed }) => {
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm).setPermissionProfiles(ADMIN, {
      id: employee.id,
      profiles: ["custom.00000000-0000-4000-8000-000000000000"],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});

test("refuses an employee giving a custom profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm).setPermissionProfiles(EMPLOYEE, { id: employee.id, profiles: [key] }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("lists each stored custom profile with its label and description", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR", description: "People team" });

  expect(await employeeServices(orm).readModuleProfiles(ADMIN)).toContainEqual({
    id: key,
    label: "HR",
    description: "People team",
  });
});

test("lists a stored custom profile's description as empty when it has none", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ label: "HR" });

  expect(await employeeServices(orm).readModuleProfiles(ADMIN)).toContainEqual({
    id: key,
    label: "HR",
    description: "",
  });
});
