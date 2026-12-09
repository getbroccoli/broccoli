import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  employeeServices,
  expect,
  permissionProfileService,
  signedIn,
  test,
} from "#test/support";

const COORDINATOR = "custom.TIME_OFF_COORDINATOR";
const PERMISSIONS_EDITOR = "custom.PERMISSIONS_EDITOR";

/** Code's profiles plus two custom ones, each holding a single operation. */
const DEFINITIONS: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  [COORDINATOR]: { builtIn: false, grants: [], operations: ["timeOff.MANAGE_SETTINGS"] },
  [PERMISSIONS_EDITOR]: { builtIn: false, grants: [], operations: ["MANAGE_PERMISSIONS"] },
};

test("refuses listing profiles to a holder of time off settings only", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });

  await expect(permissionProfileService(orm).readProfiles(coordinator)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses a holder of time off settings only widening a profile", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", key],
    definitions: { ...DEFINITIONS, [key]: DEFINITIONS[COORDINATOR]! },
  });

  await expect(
    permissionProfileService(orm).saveProfile(coordinator, {
      key,
      updatedAt: "1970-01-01T00:00:00.000Z",
      label: "HR",
      operations: ["timeOff.MANAGE_SETTINGS", "MANAGE_PERMISSIONS"],
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a holder of time off settings only giving themselves Admin", async ({
  orm,
  seed,
}) => {
  const { id: employeeId } = await seed.employee();
  const coordinator = signedIn(orm, {
    employeeId,
    profiles: ["EMPLOYEE", COORDINATOR],
    definitions: DEFINITIONS,
  });

  await expect(
    employeeServices(orm).setPermissionProfiles(coordinator, {
      id: employeeId,
      profiles: ["ADMIN"],
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses editing profiles while acting as a holder of Manage permissions", async ({
  orm,
  seed,
}) => {
  const { id: employeeId } = await seed.employee();
  const acting = actingAs(orm, {
    actor: ADMIN,
    employeeId,
    profiles: ["EMPLOYEE", PERMISSIONS_EDITOR],
    definitions: DEFINITIONS,
  });

  await expect(
    permissionProfileService(orm).createProfile(acting, { label: "Payroll" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});
