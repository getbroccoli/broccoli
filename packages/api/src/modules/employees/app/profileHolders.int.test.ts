import {
  actingAs,
  ADMIN,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  signedIn,
  test,
} from "#test/support";

test("lists only the people who hold the profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const priyaUser = await seed.user({ email: "priya@example.com", permissionProfiles: ["ADMIN"] });
  await seed.employee({ firstName: "Priya", userId: priyaUser.id });
  await seed.employee({ firstName: "Ben" });

  const { edges } = await employeeServices(orm).listEmployees(ADMIN, {
    first: 50,
    filter: { permissionProfile: key },
  });

  expect(edges.map(({ node }) => node.id)).toEqual([ana.id]);
});

test("searches the holders of a profile by name", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const priyaUser = await seed.user({ email: "priya@example.com", permissionProfiles: [key] });
  const priya = await seed.employee({ firstName: "Priya", userId: priyaUser.id });

  const { edges } = await employeeServices(orm).listEmployees(ADMIN, {
    first: 50,
    filter: { permissionProfile: key, search: "pri" },
  });

  expect(edges.map(({ node }) => node.id)).toEqual([priya.id]);
});

test.for(["without MANAGE_PERMISSIONS", "acting as someone"] as const)(
  "refuses listing a profile's holders for a caller %s",
  async (caller, { orm, seed }) => {
    const { key } = await seed.permissionProfile({ label: "HR" });
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

    await expect(
      employeeServices(orm).listEmployees(ctx, { first: 50, filter: { permissionProfile: key } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

test("names the line that gave the profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: anaUser.id });
  const employees = employeeServices(orm);
  const { historyLines } = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id],
    give: [key],
    remove: [],
  });

  const givings = await employees.readProfileGivings(ADMIN, key, [ana.id]);

  expect(givings).toEqual(new Map([[ana.id, historyLines[0]]]));
  expect(givings.get(ana.id)?.author).toEqual({ kind: "SIGNED_IN_USER", id: ADMIN.user!.userId });
});

test("names the later giver after the profile was removed and given again", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: anaUser.id });
  const otherAdmin = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
  const employees = employeeServices(orm);
  const change = { employeeIds: [ana.id], give: [key], remove: [] };
  await employees.changePermissionProfiles(ADMIN, change);
  await employees.changePermissionProfiles(ADMIN, { ...change, give: [], remove: [key] });
  const { historyLines } = await employees.changePermissionProfiles(otherAdmin, change);

  const givings = await employees.readProfileGivings(ADMIN, key, [ana.id]);

  expect(givings).toEqual(new Map([[ana.id, historyLines[0]]]));
  expect(givings.get(ana.id)?.author.id).toBe(otherAdmin.user!.userId);
});

test("never takes a key that only starts with the profile's key as a giving", async ({
  orm,
  seed,
}) => {
  const dispatcher = EXAMPLE_PROFILES["example.DISPATCHER"]!;
  const employees = employeeServices(orm, {
    profiles: { ...EXAMPLE_PROFILES, "example.AB": dispatcher, "example.ABC": dispatcher },
  });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: anaUser.id });
  await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id],
    give: ["example.ABC"],
    remove: [],
  });

  expect(await employees.readProfileGivings(ADMIN, "example.AB", [ana.id])).toEqual(new Map());
});

test("leaves out a holder without a line that gave the profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ userId: anaUser.id });

  expect(await employeeServices(orm).readProfileGivings(ADMIN, key, [ana.id])).toEqual(new Map());
});

test.for(["without MANAGE_PERMISSIONS", "acting as someone"] as const)(
  "reads no givings for a caller %s",
  async (caller, { orm, seed }) => {
    const { key } = await seed.permissionProfile({ label: "HR" });
    const anaUser = await seed.user({ email: "ana@example.com" });
    const ana = await seed.employee({ userId: anaUser.id });
    const employees = employeeServices(orm);
    await employees.changePermissionProfiles(ADMIN, {
      employeeIds: [ana.id],
      give: [key],
      remove: [],
    });
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId: ana.id, profiles: ["ADMIN"] });

    expect(await employees.readProfileGivings(ctx, key, [ana.id])).toEqual(new Map());
  },
);
