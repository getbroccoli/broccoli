import { eq } from "drizzle-orm";

import {
  actingAs,
  ADMIN,
  EXAMPLE_PROFILES,
  expect,
  permissionProfileService,
  signedIn,
  test,
} from "#test/support";
import { permissionProfiles } from "../../../core/security";

test("counts people for every built-in, module and custom profile", async ({ orm, seed }) => {
  await seed.owner();
  const hr = await seed.permissionProfile();
  const inactive = await seed.permissionProfile({ label: "Former HR" });
  await orm
    .update(permissionProfiles)
    .set({ active: false })
    .where(eq(permissionProfiles.key, inactive.key));
  const ana = await seed.user({
    email: "ana@example.com",
    permissionProfiles: ["ADMIN", "example.DISPATCHER", hr.key, inactive.key],
  });
  const ben = await seed.user({
    email: "ben@example.com",
    permissionProfiles: [hr.key],
  });
  await seed.employee({ userId: ana.id });
  await seed.employee({ userId: ben.id });
  await seed.employee();
  const unused = await seed.permissionProfile({ label: "Payroll" });

  const profiles = await permissionProfileService(orm, { profiles: EXAMPLE_PROFILES }).readProfiles(
    ADMIN,
  );

  expect(Object.fromEntries(profiles.map(({ key, peopleCount }) => [key, peopleCount]))).toEqual({
    EMPLOYEE: 3,
    OWNER: 1,
    ADMIN: 1,
    "example.DISPATCHER": 1,
    [hr.key]: 2,
    [inactive.key]: 1,
    [unused.key]: 0,
  });
  expect(profiles.find(({ key }) => key === inactive.key)?.active).toBe(false);
});

test("counts zero owners before an owner exists", async ({ orm }) => {
  const profiles = await permissionProfileService(orm).readProfiles(ADMIN);

  expect(profiles.find(({ key }) => key === "OWNER")?.peopleCount).toBe(0);
});

test("lists the operations each profile grants", async ({ orm, seed }) => {
  const hr = await seed.permissionProfile();

  const profiles = await permissionProfileService(orm).readProfiles(ADMIN);

  expect(profiles.find(({ key }) => key === "ADMIN")).toMatchObject({
    operations: expect.arrayContaining(["MANAGE_PERMISSIONS"]) as unknown,
  });
  expect(profiles.find(({ key }) => key === "OWNER")).toMatchObject({
    operations: expect.arrayContaining(["RESET_WORKSPACE"]) as unknown,
  });
  expect(profiles.find(({ key }) => key === hr.key)?.operations).toEqual([]);
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses listing profiles for someone %s",
  async (caller, { orm, seed }) => {
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

    await expect(permissionProfileService(orm).readProfiles(ctx)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  },
);
