import {
  actingAs,
  ADMIN,
  employeeServices,
  expect,
  permissionProfileService,
  OWNER,
  signedIn,
  test,
} from "#test/support";

test.for([
  { change: "giving OWNER", give: ["OWNER"], remove: [] },
  {
    change: "giving an unknown key",
    give: ["custom.00000000-0000-4000-8000-000000000000"],
    remove: [],
  },
  { change: "removing OWNER", give: [], remove: ["OWNER"] },
  { change: "removing EMPLOYEE", give: [], remove: ["EMPLOYEE"] },
])("refuses $change and changes nothing", async ({ give, remove }, { orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ userId: anaUser.id });
  const employees = employeeServices(orm);

  await expect(
    employees.changePermissionProfiles(ADMIN, { employeeIds: [ana.id], give, remove }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });

  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", "ADMIN"]]]),
  );
  expect((await employees.readEmployeeHistory(OWNER, ana.id, {})).edges).toEqual([]);
});

test("refuses giving a deleted custom profile and changes nothing", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  await permissionProfileService(orm).deleteProfile(ADMIN, { key });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: anaUser.id });
  const employees = employeeServices(orm);

  await expect(
    employees.changePermissionProfiles(ADMIN, { employeeIds: [ana.id], give: [key], remove: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });

  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE"]]]),
  );
  expect((await employees.readEmployeeHistory(OWNER, ana.id, {})).edges).toEqual([]);
});

test.for(["without MANAGE_PERMISSIONS", "acting as someone"] as const)(
  "refuses a caller %s and changes nothing",
  async (caller, { orm, seed }) => {
    const anaUser = await seed.user({ email: "ana@example.com" });
    const ana = await seed.employee({ userId: anaUser.id });
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId: ana.id, profiles: ["ADMIN"] });
    const employees = employeeServices(orm);

    await expect(
      employees.changePermissionProfiles(ctx, {
        employeeIds: [ana.id],
        give: ["ADMIN"],
        remove: [],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
      new Map([[ana.id, ["EMPLOYEE"]]]),
    );
    expect((await employees.readEmployeeHistory(OWNER, ana.id, {})).edges).toEqual([]);
  },
);

test("refuses an unknown employee", async ({ orm }) => {
  await expect(
    employeeServices(orm).changePermissionProfiles(ADMIN, {
      employeeIds: ["00000000-0000-4000-8000-000000000001"],
      give: ["ADMIN"],
      remove: [],
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});
