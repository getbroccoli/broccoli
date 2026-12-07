import {
  actingAs,
  ADMIN,
  assembleProfiles,
  EMPLOYEE,
  expect,
  OWNER,
  permissionProfileService,
  test,
} from "#test/support";

test("creates an active custom profile with a generated key, trimmed label and no description", async ({
  orm,
}) => {
  const created = await permissionProfileService(orm).createProfile(ADMIN, { label: "  HR  " });

  expect(created).toMatchObject({
    key: expect.stringMatching(/^custom\.[0-9a-f-]{36}$/) as string,
    label: "HR",
    description: null,
    builtIn: false,
    active: true,
    grants: [],
  });
});

test("keeps the description it was given", async ({ orm }) => {
  const created = await permissionProfileService(orm).createProfile(OWNER, {
    label: "HR",
    description: "People team",
  });

  expect(created.description).toBe("People team");
});

test("lists the built-in profiles first, then a created profile", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, { label: "HR" });

  const profiles = await service.readProfiles(ADMIN);

  expect(profiles.map(({ key }) => key)).toEqual(["EMPLOYEE", "ADMIN", "OWNER", created.key]);
  expect(profiles.slice(0, 3).map(({ builtIn }) => builtIn)).toEqual([true, true, true]);
  expect(profiles[3]).toMatchObject({ key: created.key, builtIn: false });
});

test("refuses an empty label", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).createProfile(ADMIN, { label: "  " }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "required" }],
  });
});

test("refuses a label another custom profile has, ignoring case", async ({ orm }) => {
  const service = permissionProfileService(orm);
  await service.createProfile(ADMIN, { label: "HR" });

  await expect(service.createProfile(ADMIN, { label: "hr" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "taken" }],
  });
});

test("refuses a label matching the built-in Admin profile, ignoring case", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).createProfile(ADMIN, { label: "admin" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "taken" }],
  });
});

test("saves grants and reads them back with generated keys", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, { label: "HR" });

  const saved = await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: created.updatedAt,
    label: "HR",
    grants: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
      { object: "employee", actions: ["delete"], scope: "direct_reports" },
    ],
  });

  expect(saved.grants).toEqual([
    {
      key: expect.stringMatching(/^custom\./) as string,
      object: "employee",
      actions: ["read"],
      scope: "all",
    },
    {
      key: expect.stringMatching(/^custom\./) as string,
      object: "employee",
      actions: ["update"],
      scope: "direct_reports",
      fields: "*",
    },
    {
      key: expect.stringMatching(/^custom\./) as string,
      object: "employee",
      actions: ["delete"],
      scope: "direct_reports",
    },
  ]);
  expect(saved.updatedAt).not.toBe(created.updatedAt);

  const profile = (await service.readProfiles(ADMIN)).find(({ key }) => key === created.key)!;
  expect(profile.grants).toEqual(saved.grants);
});

test("a second save replaces the first set of grants", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, { label: "HR" });
  const first = await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: created.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });

  const second = await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: first.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "direct_reports" }],
  });

  expect(second.grants).toEqual([
    {
      key: expect.stringMatching(/^custom\./) as string,
      object: "employee",
      actions: ["delete"],
      scope: "direct_reports",
    },
  ]);
  const profile = (await service.readProfiles(ADMIN)).find(({ key }) => key === created.key)!;
  expect(profile.grants).toEqual(second.grants);
});

test("refuses a grant on an object the editor does not offer", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, { label: "HR" });

  await expect(
    service.saveProfile(ADMIN, {
      key: created.key,
      updatedAt: created.updatedAt,
      label: "HR",
      grants: [{ object: "nope", actions: ["read"], scope: "all" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
  });
});

test("refuses a save carrying a stale updatedAt and keeps the first save's grants", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, { label: "HR" });
  await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: created.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });

  await expect(
    service.saveProfile(ADMIN, {
      key: created.key,
      updatedAt: created.updatedAt,
      label: "HR",
      grants: [{ object: "employee", actions: ["delete"], scope: "direct_reports" }],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  const profile = (await service.readProfiles(ADMIN)).find(({ key }) => key === created.key)!;
  expect(profile.grants).toHaveLength(1);
  expect(profile.grants[0]).toMatchObject({ object: "employee", actions: ["read"], scope: "all" });
});

test("refuses saving an unknown key", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).saveProfile(ADMIN, {
      key: "custom.00000000-0000-4000-8000-000000000000",
      updatedAt: "2026-12-07T00:00:00.000Z",
      label: "HR",
      grants: [],
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("refuses saving a built-in profile", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).saveProfile(ADMIN, {
      key: "ADMIN",
      updatedAt: "2026-12-07T00:00:00.000Z",
      label: "Admin",
      grants: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "key", code: "not_allowed" }],
  });
});

test("refuses every method for a caller without MANAGE_PERMISSIONS", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const input = {
    key: "custom.00000000-0000-4000-8000-000000000000",
    updatedAt: "2026-12-07T00:00:00.000Z",
    label: "HR",
    grants: [],
  };

  await expect(service.readProfiles(EMPLOYEE)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(service.readObjects(EMPLOYEE)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(service.createProfile(EMPLOYEE, { label: "HR" })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(service.saveProfile(EMPLOYEE, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("lists the employee object with its actions", async ({ orm }) => {
  const objects = await permissionProfileService(orm).readObjects(ADMIN);
  const employee = objects.find(({ object }) => object === "employee");

  expect(employee && { ...employee, actions: [...employee.actions].sort() }).toEqual({
    object: "employee",
    actions: ["act_as", "create", "delete", "read", "update"],
  });
});

test("does not offer act_as on a module object", async ({ orm }) => {
  const object = "example.thing";
  const grant = {
    key: "example.manage_things",
    object,
    actions: ["create", "read", "update", "delete", "act_as"],
    scope: "all",
  };
  const profiles = assembleProfiles(
    [
      {
        id: "example",
        objects: [object],
        permissions: {
          profiles: [
            { key: "example.EDITOR", label: "Editor", description: "Edits.", grants: [grant] },
          ],
        },
      },
    ],
    [],
  );
  const objects = await permissionProfileService(orm, { profiles }).readObjects(ADMIN);

  expect(objects.find((entry) => entry.object === object)?.actions.toSorted()).toEqual([
    "create",
    "delete",
    "read",
    "update",
  ]);
});

test("refuses creating a profile while acting as an admin", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

  await expect(
    permissionProfileService(orm).createProfile(acting, { label: "HR" }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("refuses saving a profile while acting as an admin", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });
  const service = permissionProfileService(orm);
  const { key, updatedAt } = await service.createProfile(ADMIN, { label: "HR" });

  await expect(
    service.saveProfile(acting, { key, updatedAt, label: "People", grants: [] }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});
