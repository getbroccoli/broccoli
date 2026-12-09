import { ormOf } from "@getbroccoli/sdk/db";

import {
  actingAs,
  ADMIN,
  employeeInviteService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  lockWait,
  permissionProfileService,
  signedIn,
  test,
  user,
} from "#test/support";
import { permissionProfileRepository } from "../../../core/security";

test("deletes an unused custom profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();
  const service = permissionProfileService(orm);

  const deleted = await service.deleteProfile(ADMIN, { key });

  expect(deleted).toEqual({ key });
  expect((await service.readProfiles(ADMIN)).map((profile) => profile.key)).not.toContain(key);
});

test.for([
  { people: ["Ana"], message: "Remove it from 1 person first" },
  { people: ["Ana", "Ben"], message: "Remove it from 2 people first" },
])("refuses deleting a profile held by $people", async ({ people, message }, { orm, seed }) => {
  const { key } = await seed.permissionProfile();
  const holders = [];
  for (const firstName of people) {
    const { id } = await seed.user({
      email: `${firstName.toLowerCase()}@example.com`,
      permissionProfiles: [key],
    });
    holders.push(await seed.employee({ firstName, userId: id }));
  }
  const service = permissionProfileService(orm);
  const employees = employeeServices(orm);
  const before = await service.readProfiles(ADMIN);

  await expect(service.deleteProfile(ADMIN, { key })).rejects.toMatchObject({
    code: "CONFLICT",
    message,
  });

  expect(await service.readProfiles(ADMIN)).toEqual(before);
  expect(
    await employees.readPermissionProfiles(
      ADMIN,
      holders.map(({ id }) => id),
    ),
  ).toEqual(new Map(holders.map(({ id }) => [id, ["EMPLOYEE", key]])));
});

test.for(["EMPLOYEE", "ADMIN", "OWNER", "example.DISPATCHER"])(
  "refuses deleting the code profile %s",
  async (key, { orm }) => {
    const service = permissionProfileService(orm, { profiles: EXAMPLE_PROFILES });

    await expect(service.deleteProfile(ADMIN, { key })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "key", code: "not_allowed" }],
    });
  },
);

test("refuses deleting an unknown custom profile", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).deleteProfile(ADMIN, {
      key: "custom.00000000-0000-4000-8000-000000000000",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses deletion when giving the profile takes the lock first", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const service = permissionProfileService(orm);
  const remove = service.deleteProfile.bind(service);
  const wait = lockWait(orm);
  const employees = employeeServices(orm, { transact: wait.beforeCommit(transact) });

  const [gave, deleted] = await wait.during(
    employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: [key] }),
    () => remove(ADMIN, { key }),
  );

  expect(gave).toMatchObject({ status: "fulfilled" });
  expect(deleted).toMatchObject({
    status: "rejected",
    reason: { code: "CONFLICT", message: "Remove it from 1 person first" },
  });
  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toMatchObject({
    peopleCount: 1,
  });
  expect(await employees.readPermissionProfiles(ADMIN, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", key]]]),
  );
});

test("refuses giving the profile when deletion takes the lock first", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: ["ADMIN"] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const wait = lockWait(orm);
  const service = permissionProfileService(orm, { transact: wait.beforeCommit(transact) });
  const employees = employeeServices(orm);

  const [deleted, gave] = await wait.during(service.deleteProfile(ADMIN, { key }), () =>
    employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: [key] }),
  );

  expect(deleted).toEqual({ status: "fulfilled", value: { key } });
  expect(gave).toMatchObject({
    status: "rejected",
    reason: {
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "profiles", code: "not_assignable" }],
    },
  });
  expect((await service.readProfiles(ADMIN)).map((profile) => profile.key)).not.toContain(key);
  expect(await permissionProfileRepository(orm).findProfiles([anaUser.id])).toEqual(
    new Map([[anaUser.id, ["ADMIN"]]]),
  );
});

test("accepts an earlier invite with only its remaining profiles after deletion", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  const ana = await seed.employee({ firstName: "Ana" });
  const { key } = await seed.permissionProfile();
  const payroll = await seed.permissionProfile({ label: "Payroll" });
  const invites = employeeInviteService(orm);
  const [invite] = await invites.send(
    owner,
    { employeeIds: [ana.id], profiles: [key, payroll.key] },
    "https://copy.example.com",
  );
  const token = new URL(invite!.link!).hash.slice(1);
  await permissionProfileService(orm).deleteProfile(owner, { key });

  const accepted = await transact((tx) =>
    invites.accept(tx, token, async (account) => {
      const [joined] = await ormOf(tx)
        .insert(user)
        .values({ ...account, id: "invited-ana" })
        .returning({ id: user.id, email: user.email });
      return { user: joined! };
    }),
  );

  expect(accepted).toMatchObject({
    employeeId: ana.id,
    joined: { user: { id: "invited-ana", email: ana.email } },
    profiles: [payroll.key],
  });
  expect(await permissionProfileRepository(orm).findProfiles(["invited-ana"])).toEqual(
    new Map([["invited-ana", [payroll.key]]]),
  );
  expect(await invites.lookUp(token)).toBeNull();
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses deleting a profile for someone %s",
  async (caller, { orm, seed }) => {
    const { key } = await seed.permissionProfile();
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });
    const service = permissionProfileService(orm);
    const before = await service.readProfiles(ADMIN);

    await expect(service.deleteProfile(ctx, { key })).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await service.readProfiles(ADMIN)).toEqual(before);
  },
);
