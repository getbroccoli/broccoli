import { ormOf } from "@getbroccoli/sdk/db";

import {
  actingAs,
  ADMIN,
  employeeInviteService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  permissionProfileService,
  signedIn,
  test,
  user,
} from "#test/support";

const ORIGIN = "https://copy.example.com";

test("reads Ana's profiles and how many people each scope reaches from her", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ label: "HR" });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const ben = await seed.employee({ firstName: "Ben" });
  const priya = await seed.employee({ firstName: "Priya" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(priya.id, ana.id);
  await seed.manager(carl.id, ben.id);

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ana.id]);

  expect(tests).toEqual(
    new Map([
      [
        ana.id,
        {
          profiles: ["EMPLOYEE", key],
          joined: true,
          reach: [
            { scope: "self", people: 1 },
            { scope: "direct_reports", people: 2 },
            { scope: "all_reports", people: 3 },
            { scope: "managers", people: 0 },
            { scope: "all", people: 4 },
          ],
        },
      ],
    ]),
  );
});

test("counts everyone above a person as their managers", async ({ orm, seed }) => {
  const ana = await seed.employee({ firstName: "Ana" });
  const ben = await seed.employee({ firstName: "Ben" });
  const carl = await seed.employee({ firstName: "Carl" });
  await seed.manager(ben.id, ana.id);
  await seed.manager(carl.id, ben.id);

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [carl.id]);

  expect(tests.get(carl.id)?.reach).toContainEqual({ scope: "managers", people: 2 });
});

test("gives the owner OWNER", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const ownerEmployee = await seed.employee({ userId: owner.user!.userId });

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ownerEmployee.id]);

  expect(tests.get(ownerEmployee.id)?.profiles).toEqual(["EMPLOYEE", "OWNER"]);
});

test("reads what an unjoined person's open invite gives on joining", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const { key } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  await employeeInviteService(orm).send(owner, { employeeIds: [ben.id], profiles: [key] }, ORIGIN);

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ben.id]);

  expect(tests.get(ben.id)).toMatchObject({ profiles: ["EMPLOYEE", key], joined: false });
});

test("reads EMPLOYEE alone for an unjoined person without an invite", async ({ orm, seed }) => {
  const ben = await seed.employee({ firstName: "Ben" });

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ben.id]);

  expect(tests.get(ben.id)).toMatchObject({ profiles: ["EMPLOYEE"], joined: false });
});

test("drops a profile on the invite that is not loaded", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const ben = await seed.employee({ firstName: "Ben" });
  await employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
    owner,
    { employeeIds: [ben.id], profiles: ["example.DISPATCHER"] },
    ORIGIN,
  );

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ben.id]);

  expect(tests.get(ben.id)?.profiles).toEqual(["EMPLOYEE"]);
});

test("reads the profiles joining gives, without a custom one deactivated since the invite", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const { key, updatedAt } = await seed.permissionProfile({ label: "HR" });
  const ben = await seed.employee({ firstName: "Ben" });
  const invites = employeeInviteService(orm);
  const invite = { employeeIds: [ben.id], profiles: ["ADMIN", key] };
  const [sent] = await invites.send(owner, invite, ORIGIN);
  await permissionProfileService(orm).setProfileActive(ADMIN, { key, active: false, updatedAt });
  await seed.builtInProfile({ key: "ADMIN", active: false });

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ben.id]);
  const joined = await transact((tx) =>
    invites.accept(tx, new URL(sent!.link!).hash.slice(1), async (account) => {
      const [created] = await ormOf(tx)
        .insert(user)
        .values({ ...account, id: "invited-ben" })
        .returning({ id: user.id });
      return { user: created! };
    }),
  );

  expect(joined?.profiles).toEqual(["ADMIN"]);
  expect(tests.get(ben.id)?.profiles).toEqual(["EMPLOYEE", "ADMIN"]);
});

test("reads a deactivated custom profile of someone who joined with it", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ label: "HR", active: false });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });

  const tests = await employeeServices(orm).readPermissionTest(ADMIN, [ana.id]);

  expect(tests.get(ana.id)).toMatchObject({ profiles: ["EMPLOYEE", key], joined: true });
});

test.for([
  "without MANAGE_PERMISSIONS",
  "who is an agent's user without MANAGE_PERMISSIONS",
  "acting as someone",
] as const)("reads nothing for a caller %s", async (caller, { orm, seed }) => {
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const ctx =
    caller === "acting as someone"
      ? actingAs(orm, { actor: ADMIN, employeeId: ana.id, profiles: ["ADMIN"] })
      : signedIn(orm, {
          employeeId: ana.id,
          profiles: ["EMPLOYEE"],
          agentConnection:
            caller === "without MANAGE_PERMISSIONS"
              ? undefined
              : { id: "agent-connection", scopes: ["broccoli:read"] },
        });

  expect(await employeeServices(orm).readPermissionTest(ctx, [ana.id])).toEqual(new Map());
});
