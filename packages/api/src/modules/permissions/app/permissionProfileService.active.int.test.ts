import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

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

import { CODE_UPDATED_AT } from "./profileVersion";

test("deactivates Admin", async ({ orm }) => {
  const service = permissionProfileService(orm);

  await service.setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: CODE_UPDATED_AT,
  });

  const profiles = await service.readProfiles(ADMIN);
  expect(profiles.find(({ key }) => key === "ADMIN")?.active).toBe(false);
});

test("activates a deactivated Admin", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = await service.setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: CODE_UPDATED_AT,
  });

  const admin = await service.setProfileActive(ADMIN, { key: "ADMIN", active: true, updatedAt });

  expect(admin.active).toBe(true);
});

test("deactivates a custom profile and changes its version", async ({ orm, seed }) => {
  const { key, updatedAt } = await seed.permissionProfile();

  const after = await permissionProfileService(orm).setProfileActive(ADMIN, {
    key,
    active: false,
    updatedAt,
  });

  expect(after.active).toBe(false);
  expect(after.updatedAt).not.toBe(updatedAt);
});

test.for(["EMPLOYEE", "OWNER", "example.DISPATCHER"])(
  "refuses deactivating %s",
  async (key, { orm }) => {
    await expect(
      permissionProfileService(orm, { profiles: EXAMPLE_PROFILES }).setProfileActive(ADMIN, {
        key,
        active: false,
        updatedAt: CODE_UPDATED_AT,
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
      updatedAt: "2026-12-07T00:00:00.000Z",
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
      permissionProfileService(orm).setProfileActive(ctx, {
        key: "ADMIN",
        active: false,
        updatedAt: CODE_UPDATED_AT,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

test("records deactivating Admin on the profile", async ({ orm, transact }) => {
  const history = profileHistory(orm, transact);

  await permissionProfileService(orm).setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: CODE_UPDATED_AT,
  });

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
  await service.setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: CODE_UPDATED_AT,
  });
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const admin = signedIn(orm, { employeeId, profiles: ["EMPLOYEE", "ADMIN"], definitions });

  await expect(service.readProfiles(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a second switch carrying the version the first replaced", async ({
  orm,
  seed,
  transact,
}) => {
  const { key, updatedAt } = await seed.permissionProfile();
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const switched = await service.setProfileActive(ADMIN, { key, active: false, updatedAt });

  await expect(
    service.setProfileActive(ADMIN, { key, active: false, updatedAt }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Someone changed this profile; reload to see their changes",
  });

  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(
    switched,
  );
  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges).toHaveLength(1);
});

test("refuses a save carrying the version from before a switch", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { key, updatedAt } = await service.createProfile(ADMIN, { label: "HR" });
  const switched = await service.setProfileActive(ADMIN, { key, active: false, updatedAt });

  await expect(
    service.saveProfile(ADMIN, { key, updatedAt, label: "People ops" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(
    switched,
  );
});

test("refuses a switch carrying the version from before a save", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { key, updatedAt } = await service.createProfile(ADMIN, { label: "HR" });
  const saved = await service.saveProfile(ADMIN, { key, updatedAt, label: "People ops" });

  await expect(
    service.setProfileActive(ADMIN, { key, active: false, updatedAt }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(saved);
});

test("refuses a second first switch of Admin", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const switched = await service.setProfileActive(ADMIN, {
    key: "ADMIN",
    active: false,
    updatedAt: CODE_UPDATED_AT,
  });

  await expect(
    service.setProfileActive(ADMIN, { key: "ADMIN", active: true, updatedAt: CODE_UPDATED_AT }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Someone changed this profile; reload to see their changes",
  });

  expect((await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")).toEqual(switched);
});

test("refuses switching Admin with no row and a version other than code's", async ({ orm }) => {
  const service = permissionProfileService(orm);

  await expect(
    service.setProfileActive(ADMIN, {
      key: "ADMIN",
      active: false,
      updatedAt: "2026-12-07T00:00:00.000Z",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  expect((await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")).toMatchObject({
    active: true,
    updatedAt: CODE_UPDATED_AT,
  });
});

test("refuses a switch whose updatedAt is not a date", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();

  await expect(
    permissionProfileService(orm).setProfileActive(ADMIN, {
      key,
      active: false,
      updatedAt: "yesterday",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "updatedAt", code: "invalid" }],
  });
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
