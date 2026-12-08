import { sql } from "drizzle-orm";
import { ormOf } from "@broccoli/sdk/db";

import {
  actingAs,
  ADMIN,
  employeeInviteService,
  employeeServices,
  expect,
  OWNER,
  permissionProfileService,
  signedIn,
  test,
  user,
} from "#test/support";

test("gives HR to Ana and Priya and keeps the profiles they hold", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const priyaUser = await seed.user({ email: "priya@example.com" });
  const priya = await seed.employee({ firstName: "Priya", userId: priyaUser.id });
  const employees = employeeServices(orm);

  const result = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id, priya.id],
    give: [key],
    remove: [],
  });

  expect(result.skipped).toEqual([]);
  expect(result.employees.map(({ id }) => id).sort()).toEqual([ana.id, priya.id].sort());
  expect(await employees.readPermissionProfiles(OWNER, [ana.id, priya.id])).toEqual(
    new Map([
      [ana.id, ["EMPLOYEE", "ADMIN", key]],
      [priya.id, ["EMPLOYEE", key]],
    ]),
  );
});

test("writes a history line only for the people whose profiles changed", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ userId: anaUser.id });
  const priyaUser = await seed.user({ email: "priya@example.com" });
  const priya = await seed.employee({ userId: priyaUser.id });
  const employees = employeeServices(orm);

  const { historyLines } = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id, priya.id],
    give: [key],
    remove: [],
  });

  expect(historyLines).toMatchObject([
    {
      recordId: priya.id,
      operation: "UPDATED",
      author: { kind: "SIGNED_IN_USER", id: ADMIN.user!.userId },
      changes: [
        { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: `EMPLOYEE, ${key}` },
      ],
    },
  ]);
  expect((await employees.readEmployeeHistory(OWNER, ana.id, {})).edges).toEqual([]);
});

test("removes only the profile asked for", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN", key] });
  const ana = await seed.employee({ userId: anaUser.id });
  const employees = employeeServices(orm);

  const { historyLines } = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ana.id],
    give: [],
    remove: [key],
  });

  expect(historyLines.map(({ changes }) => changes)).toEqual([
    [
      {
        field: "permissionProfiles",
        oldValue: `EMPLOYEE, ADMIN, ${key}`,
        newValue: "EMPLOYEE, ADMIN",
      },
    ],
  ]);
  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", "ADMIN"]]]),
  );
});

test("skips the owner and leaves their profiles unchanged", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const ownerEmployee = await seed.employee({ userId: owner.user!.userId });
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ userId: anaUser.id });
  const employees = employeeServices(orm);

  const result = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ownerEmployee.id, ana.id],
    give: ["ADMIN"],
    remove: [],
  });

  expect(result.skipped).toEqual([{ employeeId: ownerEmployee.id, reason: "IS_OWNER" }]);
  expect(await employees.readPermissionProfiles(OWNER, [ownerEmployee.id])).toEqual(
    new Map([[ownerEmployee.id, ["EMPLOYEE", "OWNER"]]]),
  );
  expect((await employees.readEmployeeHistory(OWNER, ownerEmployee.id, {})).edges).toEqual([]);
});

test("adds the profile to an unjoined person's open invite without a new link", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  const invites = employeeInviteService(orm);
  const [invite] = await invites.send(owner, { employeeIds: [ben.id] }, "https://copy.example.com");
  const token = new URL(invite!.link!).hash.slice(1);

  const result = await employeeServices(orm).changePermissionProfiles(ADMIN, {
    employeeIds: [ben.id],
    give: [key],
    remove: [],
  });

  expect(result.skipped).toEqual([]);
  expect(result.historyLines).toMatchObject([
    {
      recordId: ben.id,
      changes: [
        { field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: `EMPLOYEE, ${key}` },
      ],
    },
  ]);
  expect((await orm.execute(sql`select profiles from employee_invites`)).rows).toEqual([
    { profiles: [key] },
  ]);
  expect(await invites.lookUp(token)).not.toBeNull();
  expect(invites.sentJobs).toEqual([]);
});

test("an invited person holds the given profile on joining, with the giver's line", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  const invites = employeeInviteService(orm);
  const [invite] = await invites.send(owner, { employeeIds: [ben.id] }, "https://copy.example.com");
  const token = new URL(invite!.link!).hash.slice(1);
  const employees = employeeServices(orm);
  const { historyLines } = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [ben.id],
    give: [key],
    remove: [],
  });

  await transact((tx) =>
    invites.accept(tx, token, async (account) => {
      const [joined] = await ormOf(tx)
        .insert(user)
        .values({ ...account, id: "invited-ben" })
        .returning({ id: user.id });
      return { user: joined! };
    }),
  );

  expect((await employees.readPermissionProfiles(OWNER, [ben.id])).get(ben.id)).toEqual([
    "EMPLOYEE",
    key,
  ]);
  expect(await employees.readProfileGivings(ADMIN, key, [ben.id])).toEqual(
    new Map([[ben.id, historyLines[0]]]),
  );
});

test("skips an unjoined person without an open invite", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const carl = await seed.employee({ firstName: "Carl" });
  const employees = employeeServices(orm);

  const result = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [carl.id],
    give: [key],
    remove: [],
  });

  expect(result).toMatchObject({
    historyLines: [],
    skipped: [{ employeeId: carl.id, reason: "NOT_INVITED_YET" }],
  });
  expect((await orm.execute(sql`select 1 from employee_invites`)).rows).toEqual([]);
  expect((await employees.readEmployeeHistory(OWNER, carl.id, {})).edges).toEqual([]);
});

test("skips an unjoined person whose open invite went to an old email", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const carl = await seed.employee({ firstName: "Carl" });
  await employeeInviteService(orm).send(
    owner,
    { employeeIds: [carl.id] },
    "https://copy.example.com",
  );
  const employees = employeeServices(orm);
  await employees.updateEmployee(owner, { id: carl.id, email: "carl.new@example.com" });

  const result = await employees.changePermissionProfiles(ADMIN, {
    employeeIds: [carl.id],
    give: [key],
    remove: [],
  });

  expect(result).toMatchObject({
    historyLines: [],
    skipped: [{ employeeId: carl.id, reason: "NOT_INVITED_YET" }],
  });
  expect((await orm.execute(sql`select profiles from employee_invites`)).rows).toEqual([
    { profiles: [] },
  ]);
});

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

test("lets an admin give a profile to themselves", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ userId: anaUser.id });
  const self = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE", "ADMIN"] });
  const employees = employeeServices(orm);

  await employees.changePermissionProfiles(self, {
    employeeIds: [ana.id],
    give: [key],
    remove: [],
  });

  expect(await employees.readPermissionProfiles(OWNER, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", "ADMIN", key]]]),
  );
});

test("removes ADMIN from the last admin", async ({ orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ userId: anaUser.id });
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
