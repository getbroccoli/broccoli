import type { Orm, Transact } from "@broccoli/sdk/db";
import { PERMISSION_PROFILES } from "@broccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  createLogger,
  createRecordHistoryReaderService,
  customFieldsService,
  EXAMPLE_PROFILES,
  expect,
  permissionProfileService,
  permissionsModule,
  readProfileDefinitions,
  signedIn,
  test,
} from "#test/support";

test("deactivates Admin", async ({ orm }) => {
  const service = permissionProfileService(orm);

  await service.setProfileActive(ADMIN, { key: "ADMIN", active: false });

  const profiles = await service.readProfiles(ADMIN);
  expect(profiles.find(({ key }) => key === "ADMIN")?.active).toBe(false);
});

test("activates a deactivated Admin", async ({ orm }) => {
  const service = permissionProfileService(orm);
  await service.setProfileActive(ADMIN, { key: "ADMIN", active: false });

  const admin = await service.setProfileActive(ADMIN, { key: "ADMIN", active: true });

  expect(admin.active).toBe(true);
});

test("deactivates a custom profile and changes its version", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();
  const service = permissionProfileService(orm);
  const before = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  const after = await service.setProfileActive(ADMIN, { key, active: false });

  expect(after.active).toBe(false);
  expect(after.updatedAt).not.toBe(before.updatedAt);
});

test.for(["EMPLOYEE", "OWNER", "example.DISPATCHER"])(
  "refuses deactivating %s",
  async (key, { orm }) => {
    await expect(
      permissionProfileService(orm, { profiles: EXAMPLE_PROFILES }).setProfileActive(ADMIN, {
        key,
        active: false,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "key", code: "not_allowed" }],
    });
  },
);

test("refuses deactivating an unknown custom profile", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).setProfileActive(ADMIN, {
      key: "custom.00000000-0000-4000-8000-000000000000",
      active: false,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses deactivating Admin for someone %s",
  async (caller, { orm, seed }) => {
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

    await expect(
      permissionProfileService(orm).setProfileActive(ctx, { key: "ADMIN", active: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

test("records deactivating Admin on the profile", async ({ orm, transact }) => {
  const history = profileHistory(orm, transact);

  await permissionProfileService(orm).setProfileActive(ADMIN, { key: "ADMIN", active: false });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", "ADMIN", {});
  expect(edges).toMatchObject([
    {
      node: {
        recordId: "ADMIN",
        operation: "UPDATED",
        changes: [{ field: "active", oldValue: "true", newValue: "false" }],
      },
    },
  ]);
});

test("an admin whose Admin is deactivated loses MANAGE_PERMISSIONS", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const service = permissionProfileService(orm);
  await service.setProfileActive(ADMIN, { key: "ADMIN", active: false });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const admin = signedIn(orm, { employeeId, profiles: ["EMPLOYEE", "ADMIN"], definitions });

  await expect(service.readProfiles(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

function profileHistory(orm: Orm, transact: Transact) {
  const { recordTypes } = permissionsModule({
    orm,
    transact,
    profiles: PERMISSION_PROFILES,
    logger: createLogger("silent"),
    customFields: customFieldsService(orm, []),
    recordTypes: () => ({}),
  });
  return createRecordHistoryReaderService(orm, recordTypes ?? {});
}
