import type { Orm, Transact } from "@getbroccoli/sdk/db";

import {
  actingAs,
  ADMIN,
  createLogger,
  createRecordHistoryReaderService,
  customFieldsService,
  employeeServices,
  EXAMPLE_PROFILES,
  expect,
  permissionProfileService,
  permissionsModule,
  signedIn,
  test,
} from "#test/support";

test("records a profile's creation on its stable key", async ({ orm, transact }) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);

  const { key } = await service.createProfile(ADMIN, { label: "HR" });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges).toMatchObject([
    { node: { recordId: key, operation: "CREATED", author: { id: ADMIN.user!.userId } } },
  ]);
});

test("records a duplicate's creation on the copy", async ({ orm, seed, transact }) => {
  const { key } = await seed.permissionProfile();
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);

  const copy = await service.duplicateProfile(ADMIN, { key });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", copy.key, {});
  expect(edges).toMatchObject([{ node: { recordId: copy.key, operation: "CREATED" } }]);
  expect((await history.readHistory(ADMIN, "permission_profile", key, {})).edges).toEqual([]);
});

test("records the old and new metadata when a profile is edited", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile({ description: "HR team" });
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "People ops",
    description: "People operations team",
  });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        changes: expect.arrayContaining([
          { field: "label", oldValue: "HR", newValue: "People ops" },
          { field: "description", oldValue: "HR team", newValue: "People operations team" },
        ]) as unknown,
      },
    },
  ]);
});

test("describes a grant change in words", async ({ orm, seed, transact }) => {
  const { key } = await seed.permissionProfile({
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "direct_reports" }],
  });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges).toMatchObject([
    {
      node: {
        operation: "UPDATED",
        changes: [
          {
            field: "grants",
            oldValue: expect.stringMatching(/\b(view|read)\b/i) as string,
            newValue: expect.stringMatching(/\b(delete|remove)\b/i) as string,
          },
        ],
      },
    },
  ]);
});

test("names the field limits in the words of a fields-only change", async ({ orm, transact }) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const edit = { object: "employee", actions: ["update"], scope: "all_reports" };
  const { key, updatedAt } = await service.createProfile(ADMIN, {
    label: "HR",
    grants: [{ ...edit, fields: ["jobTitle"] }],
  });

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    grants: [{ ...edit, fields: ["jobTitle", "locationId"] }],
  });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges[0]?.node.changes).toMatchObject([
    {
      field: "grants",
      oldValue: "Edit employee (all reports): jobTitle",
      newValue: "Edit employee (all reports): jobTitle, locationId",
    },
  ]);
});

test("describes omitted ordinary fields on an Edit grant in history", async ({
  orm,
  seed,
  transact,
}) => {
  const service = permissionProfileService(orm);
  const read = { object: "employee", actions: ["read"], scope: "all" } as const;
  const edit = { object: "employee", actions: ["update"], scope: "all_reports" } as const;
  const { key } = await seed.permissionProfile({ grants: [read, edit] });
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    grants: [read, { ...edit, fields: "*" }],
  });

  const { edges } = await profileHistory(orm, transact).readHistory(
    ADMIN,
    "permission_profile",
    key,
    {},
  );
  expect(edges[0]?.node.changes).toEqual([
    {
      field: "grants",
      oldValue: "Edit employee (all reports): no ordinary fields; View employee (all)",
      newValue: "Edit employee (all reports); View employee (all)",
    },
  ]);
});

test.for([
  { sensitiveFields: [], words: "no ordinary fields" },
  { sensitiveFields: ["example.salary"], words: "no ordinary fields; sensitive: example.salary" },
])(
  "describes empty ordinary fields in history as $words",
  async ({ sensitiveFields, words }, { orm, seed, transact }) => {
    const edit = {
      object: "employee",
      actions: ["read", "update"] as const,
      scope: "all_reports" as const,
    };
    const { key } = await seed.permissionProfile({
      grants: [{ ...edit, fields: [], sensitiveFields }],
    });
    const service = permissionProfileService(orm);
    const { updatedAt } = (await service.readProfiles(ADMIN)).find(
      (profile) => profile.key === key,
    )!;
    await service.saveProfile(ADMIN, {
      key,
      updatedAt,
      label: "HR",
      grants: [{ ...edit, fields: "*" }],
    });

    const { edges } = await profileHistory(orm, transact).readHistory(
      ADMIN,
      "permission_profile",
      key,
      {},
    );
    expect(edges[0]?.node.changes).toEqual([
      {
        field: "grants",
        oldValue: `View, Edit employee (all reports): ${words}`,
        newValue: "View, Edit employee (all reports)",
      },
    ]);
  },
);

test("records no edit when a save only regenerates grant keys", async ({ orm, transact }) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const grants = [{ object: "employee", actions: ["read"], scope: "all" }];
  const { key, updatedAt } = await service.createProfile(ADMIN, { label: "HR", grants });

  await service.saveProfile(ADMIN, { key, updatedAt, label: "HR", grants });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});

test("refuses a stale rename without overwriting the profile or adding history", async ({
  orm,
  transact,
}) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { key, updatedAt } = await service.createProfile(ADMIN, { label: "HR" });
  const saved = await service.saveProfile(ADMIN, { key, updatedAt, label: "People ops" });

  await expect(
    service.saveProfile(ADMIN, { key, updatedAt, label: "People team" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Someone changed this profile; reload to see their changes",
  });

  expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(saved);
  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges.map(({ node }) => node.operation)).toEqual(["UPDATED", "CREATED"]);
});

test("keeps a deleted profile's history readable to an admin", async ({ orm, transact }) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { key } = await service.createProfile(ADMIN, { label: "HR" });

  await service.deleteProfile(ADMIN, { key });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", key, {});
  expect(edges.map(({ node }) => node.operation)).toEqual(["DELETED", "CREATED"]);
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses reading profile history for someone %s",
  async (caller, { orm, seed, transact }) => {
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });
    const service = permissionProfileService(orm);
    const history = profileHistory(orm, transact);
    const { key } = await service.createProfile(ADMIN, { label: "HR" });

    await expect(history.readHistory(ctx, "permission_profile", key, {})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    expect((await history.readHistory(ADMIN, "permission_profile", key, {})).edges).toHaveLength(1);
  },
);

test("keeps giving and removing a profile in Ana's employee history", async ({
  orm,
  seed,
  transact,
}) => {
  const { key } = await seed.permissionProfile();
  const anaUser = await seed.user({ email: "ana@example.com" });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const employees = employeeServices(orm);

  await employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: [key] });
  await employees.setPermissionProfiles(ADMIN, { id: ana.id, profiles: [] });

  const { edges } = await employees.readEmployeeHistory(ADMIN, ana.id, {});
  expect(edges.map(({ node }) => node.changes)).toMatchObject([
    [{ field: "permissionProfiles", oldValue: `EMPLOYEE, ${key}`, newValue: "EMPLOYEE" }],
    [{ field: "permissionProfiles", oldValue: "EMPLOYEE", newValue: `EMPLOYEE, ${key}` }],
  ]);
  expect(
    (await profileHistory(orm, transact).readHistory(ADMIN, "permission_profile", key, {})).edges,
  ).toEqual([]);
});

function profileHistory(orm: Orm, transact: Transact) {
  const { recordTypes } = permissionsModule({
    orm,
    transact,
    profiles: EXAMPLE_PROFILES,
    logger: createLogger("silent"),
    customFields: customFieldsService(orm, []),
    recordTypes: () => ({}),
  });
  return createRecordHistoryReaderService(orm, recordTypes ?? {});
}
