import { ADMIN, employeeInviteService, employeeServices, expect, OWNER, test } from "#test/support";

test("refuses giving a deactivated Admin to someone without it", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });
  const user = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm).setPermissionProfiles(ADMIN, { id: ana.id, profiles: ["ADMIN"] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});

test("keeps a holder's deactivated Admin while their other profiles change", async ({
  orm,
  seed,
}) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });
  const hr = await seed.permissionProfile({ label: "HR" });
  const user = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: ["ADMIN", hr.key] });

  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", "ADMIN", hr.key]]]),
  );
});

test("refuses giving a deactivated Admin in bulk", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });
  const user = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm).changePermissionProfiles(ADMIN, {
      employeeIds: [ana.id],
      give: ["ADMIN"],
      remove: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});

test("removes a deactivated Admin in bulk", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });
  const user = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id],
    give: [],
    remove: ["ADMIN"],
  });

  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE"]]]),
  );
});

test("refuses inviting someone with a deactivated Admin", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });
  const owner = await seed.owner();
  const employee = await seed.employee();

  await expect(
    employeeInviteService(orm).send(
      owner,
      { employeeIds: [employee.id], profiles: ["ADMIN"] },
      "https://copy.example.com",
    ),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});
