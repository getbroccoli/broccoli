import { ADMIN, expect, permissionProfileService, test } from "#test/support";

test("keeps a stored grant on an object the catalog no longer offers when the editor saves", async ({
  orm,
  seed,
}) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "retired.thing", actions: ["read"], scope: "all" },
    ],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const retired = stored.grants.find(({ object }) => object === "retired.thing")!;

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "direct_reports" }],
  });

  expect(saved.grants).toHaveLength(2);
  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "employee",
    actions: ["delete"],
    scope: "direct_reports",
  });
  expect(saved.grants).toContainEqual(retired);

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual(saved.grants);
});

test("keeps it when the editor saves no grants at all", async ({ orm, seed }) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "retired.thing", actions: ["read"], scope: "all" },
    ],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const retired = stored.grants.find(({ object }) => object === "retired.thing")!;

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "HR",
    grants: [],
  });

  expect(saved.grants).toEqual([retired]);

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual([retired]);
});

test("still refuses a submitted grant on an object outside the catalog", async ({ orm, seed }) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "retired.thing", actions: ["read"], scope: "all" },
    ],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;

  await expect(
    service.saveProfile(ADMIN, {
      key,
      updatedAt: stored.updatedAt,
      label: "HR",
      grants: [{ object: "retired.thing", actions: ["read"], scope: "all" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
  });

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual(stored.grants);
});

test("refuses saving a profile with a document grant", async ({ orm, seed }) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;

  await expect(
    service.saveProfile(ADMIN, {
      key,
      updatedAt: stored.updatedAt,
      label: "HR",
      grants: [{ object: "document", actions: ["read"], scope: "all" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
  });

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual(stored.grants);
});
