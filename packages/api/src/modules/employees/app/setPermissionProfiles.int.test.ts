import {
  actingAs,
  ADMIN,
  EMPLOYEE,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  OWNER,
  signedIn,
  test,
} from "#test/support";

test("refuses changing permission profiles while acting as an ordinary employee", async ({
  orm,
  seed,
}) => {
  const joined = await seed.user({ email: "casey@example.com" });
  const employee = await seed.employee({ userId: joined.id });
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId: employee.id,
  });

  await expect(
    employeeServices(orm).setPermissionProfiles(acting, { id: employee.id, profiles: ["ADMIN"] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("allows an admin to make a joined employee an admin and records the change", async ({
  orm,
  seed,
}) => {
  const user = await seed.user({ email: "anna@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  const result = await employees.setPermissionProfiles(ADMIN, {
    id: employee.id,
    profiles: ["ADMIN"],
    changeReason: "Manages the workspace",
  });

  expect(result.employee).toEqual(employee);
  expect(result.historyLine).toMatchObject({
    recordId: employee.id,
    operation: "UPDATED",
    reason: "Manages the workspace",
    changes: [{ field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: "EMPLOYEE, ADMIN" }],
  });
  expect(
    (await employees.readEmployeeHistory(OWNER, employee.id, {})).edges.map(({ node }) => node),
  ).toEqual([result.historyLine]);
  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE", "ADMIN"]]]),
  );
});

test("allows an admin to remove ADMIN and records the change", async ({ orm, seed }) => {
  const user = await seed.user({ email: "anna@example.com", permissionProfiles: ["ADMIN"] });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  const { historyLine } = await employees.setPermissionProfiles(ADMIN, {
    id: employee.id,
    profiles: [],
  });

  expect(historyLine?.changes).toEqual([
    { field: "permissionProfiles", oldValue: "EMPLOYEE, ADMIN", newValue: "EMPLOYEE" },
  ]);
  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE"]]]),
  );
});

test("stores ADMIN once and never stores the default profile", async ({ orm, seed }) => {
  const user = await seed.user({ email: "anna@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await employees.setPermissionProfiles(ADMIN, {
    id: employee.id,
    profiles: ["EMPLOYEE", "ADMIN", "ADMIN"],
  });

  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE", "ADMIN"]]]),
  );
});

test("refuses assigning OWNER", async ({ orm, seed }) => {
  const user = await seed.user({ email: "anna@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await expect(
    employees.setPermissionProfiles(ADMIN, { id: employee.id, profiles: ["OWNER"] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });

  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE"]]]),
  );
});

test("records one profile change when two admins assign the same profiles concurrently", async ({
  orm,
  seed,
}) => {
  const user = await seed.user({ email: "anna@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);
  const otherAdmin = signedIn(orm, { profiles: ["EMPLOYEE", "ADMIN"], employeeId: null });

  await Promise.all([
    employees.setPermissionProfiles(ADMIN, { id: employee.id, profiles: ["ADMIN"] }),
    employees.setPermissionProfiles(otherAdmin, { id: employee.id, profiles: ["ADMIN"] }),
  ]);

  const { edges } = await employees.readEmployeeHistory(OWNER, employee.id, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node.changes).toEqual([
    { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: "EMPLOYEE, ADMIN" },
  ]);
});

test.for(["ADMIN", "EMPLOYEE"] as const)(
  "records nothing when the profile is already %s",
  async (profile, { orm, seed }) => {
    const user = await seed.user({
      email: "anna@example.com",
      permissionProfiles: profile === "ADMIN" ? ["ADMIN"] : [],
    });
    const employee = await seed.employee({ userId: user.id });
    const employees = employeeServices(orm);

    const result = await employees.setPermissionProfiles(ADMIN, {
      id: employee.id,
      profiles: [profile],
    });

    expect(result).toEqual({ employee, historyLine: null });
    expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
  },
);

test("refuses changing the profile of an employee who has not joined", async ({ orm, seed }) => {
  const employee = await seed.employee();

  await expect(
    employeeServices(orm).setPermissionProfiles(ADMIN, { id: employee.id, profiles: ["ADMIN"] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "id", code: "not_joined" }],
  });
});

test("refuses changing the owner's permissions", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const employee = await seed.employee({ userId: owner.user!.userId });
  const employees = employeeServices(orm);

  await expect(
    employees.setPermissionProfiles(ADMIN, { id: employee.id, profiles: ["EMPLOYEE"] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "The owner's permissions cannot change.",
  });

  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE", "OWNER"]]]),
  );
  expect((await employees.readEmployeeHistory(OWNER, employee.id, {})).edges).toEqual([]);
});

test("refuses an employee assigning permission profiles", async ({ orm, seed }) => {
  const user = await seed.user({ email: "anna@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);

  await expect(
    employees.setPermissionProfiles(EMPLOYEE, { id: employee.id, profiles: ["ADMIN"] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });

  expect(await employees.readPermissionProfiles(OWNER, [employee.id])).toEqual(
    new Map([[employee.id, ["EMPLOYEE"]]]),
  );
});

test("refuses changing the profile of an unknown employee", async ({ orm }) => {
  await expect(
    employeeServices(orm).setPermissionProfiles(ADMIN, {
      id: "00000000-0000-4000-8000-000000000001",
      profiles: ["ADMIN"],
    }),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "No employee has this id.",
  });
});

test("reads joined employees' profiles and leaves out employees without a user", async ({
  orm,
  seed,
}) => {
  const user = await seed.user({ email: "anna@example.com" });
  const joined = await seed.employee({ userId: user.id });
  const notJoined = await seed.employee();

  const profiles = await employeeServices(orm).readPermissionProfiles(EMPLOYEE, [
    joined.id,
    notJoined.id,
  ]);

  expect(profiles).toEqual(new Map([[joined.id, ["EMPLOYEE"]]]));
});

test("records and reads the module profile an admin gives a joined employee", async ({
  orm,
  seed,
}) => {
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm, { profiles: EXAMPLE_PROFILES });

  const { historyLine } = await employees.setPermissionProfiles(ADMIN, {
    id: employee.id,
    profiles: ["example.DISPATCHER"],
  });

  expect(historyLine?.changes).toEqual([
    { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: "EMPLOYEE, example.DISPATCHER" },
  ]);
  expect((await employees.readPermissionProfiles(ADMIN, [employee.id])).get(employee.id)).toEqual([
    "EMPLOYEE",
    "example.DISPATCHER",
  ]);
});

test("refuses giving an unknown module profile", async ({ orm, seed }) => {
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });

  await expect(
    employeeServices(orm, { profiles: EXAMPLE_PROFILES }).setPermissionProfiles(ADMIN, {
      id: employee.id,
      profiles: ["example.UNKNOWN"],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });
});

test("keeps a stored profile hidden and unassignable until its module returns", async ({
  orm,
  seed,
}) => {
  const user = await seed.user({
    email: "ana@example.com",
    permissionProfiles: ["example.DISPATCHER"],
  });
  const employee = await seed.employee({ userId: user.id });
  const employees = employeeServices(orm);
  expect((await employees.readPermissionProfiles(ADMIN, [employee.id])).get(employee.id)).toEqual([
    "EMPLOYEE",
  ]);
  await expect(
    employees.setPermissionProfiles(ADMIN, { id: employee.id, profiles: ["example.DISPATCHER"] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "profiles", code: "not_assignable" }],
  });

  const { historyLine } = await employees.setPermissionProfiles(ADMIN, {
    id: employee.id,
    profiles: ["ADMIN"],
  });

  expect(historyLine?.changes).toEqual([
    { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: "EMPLOYEE, ADMIN" },
  ]);
  const loaded = employeeServices(orm, { profiles: EXAMPLE_PROFILES });
  expect((await loaded.readPermissionProfiles(ADMIN, [employee.id])).get(employee.id)).toEqual([
    "EMPLOYEE",
    "ADMIN",
    "example.DISPATCHER",
  ]);
});

test("gives a stored custom profile and reads it back after EMPLOYEE", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const user = await seed.user({ email: "ana@example.com" });
  const employee = await seed.employee({ userId: user.id });

  await employeeServices(orm).setPermissionProfiles(ADMIN, { id: employee.id, profiles: [key] });

  expect(await employeeServices(orm).readPermissionProfiles(OWNER, [employee.id])).toEqual(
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
