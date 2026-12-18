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
  const retiredInput = {
    object: retired.object,
    actions: retired.actions,
    scope: retired.scope,
  };

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["delete"], scope: "direct_reports" }, retiredInput],
  });

  expect(saved.grants).toHaveLength(2);
  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "employee",
    actions: ["delete"],
    scope: "direct_reports",
  });
  expect(saved.grants).toContainEqual({
    ...retired,
    key: expect.stringMatching(/^custom\./) as string,
  });

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual(saved.grants);
});

test("removes stored grants the editor omits when the editor saves no grants at all", async ({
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

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "HR",
    grants: [],
  });

  expect(saved.grants).toEqual([]);

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual([]);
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
      grants: [{ object: "retired.thing", actions: ["delete"], scope: "self" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
  });

  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual(stored.grants);
});

test("keeps a stored malformed document restriction when echoed and removes it when omitted", async ({
  orm,
  seed,
}) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "Legacy",
    grants: [
      { object: "document", actions: ["read"], scope: "all", onlyRecords: { category: [] } },
    ],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const storedDocument = stored.grants.find(({ object }) => object === "document")!;
  expect(storedDocument.onlyRecords).toEqual({ category: [] });
  const documentInput = {
    object: storedDocument.object,
    actions: storedDocument.actions,
    scope: storedDocument.scope,
    onlyRecords: storedDocument.onlyRecords,
  };
  const employeeGrant = { object: "employee", actions: ["read"], scope: "all" };

  const echoed = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "Legacy",
    grants: [documentInput, employeeGrant],
  });

  const echoedDocument = echoed.grants.find(({ object }) => object === "document")!;
  expect(echoedDocument.onlyRecords).toEqual(storedDocument.onlyRecords);
  expect(echoed.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    ...employeeGrant,
  });

  const omitted = await service.saveProfile(ADMIN, {
    key,
    updatedAt: echoed.updatedAt,
    label: "Legacy",
    grants: [employeeGrant],
  });

  expect(omitted.grants.map(({ object }) => object)).not.toContain("document");
});

test("keeps a stored null document restriction when echoed and removes it when omitted", async ({
  orm,
  seed,
}) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "Legacy",
    grants: [
      {
        object: "document",
        actions: ["read"],
        scope: "all",
        onlyRecords: null as unknown as undefined,
      },
    ],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const storedDocument = stored.grants.find(({ object }) => object === "document")!;
  expect(storedDocument.onlyRecords).toBeNull();

  const echoed = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "Legacy",
    grants: [{ object: "document", actions: ["read"], scope: "all", onlyRecords: null }],
  });

  const echoedDocument = echoed.grants.find(({ object }) => object === "document")!;
  expect(echoedDocument.onlyRecords).toBeNull();

  const omitted = await service.saveProfile(ADMIN, {
    key,
    updatedAt: echoed.updatedAt,
    label: "Legacy",
    grants: [],
  });

  expect(omitted.grants).toEqual([]);
});

test("keeps a stored literal wildcard field list when echoed and removes it when omitted", async ({
  orm,
  seed,
}) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "Legacy",
    grants: [{ object: "employee", actions: ["update"], scope: "all", fields: ["*"] }],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const storedEmployee = stored.grants.find(({ object }) => object === "employee")!;
  expect(storedEmployee.fields).toEqual(["*"]);

  const echoed = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "Legacy",
    grants: [{ object: "employee", actions: ["update"], scope: "all", fields: ["*"] }],
  });

  const echoedEmployee = echoed.grants.find(({ object }) => object === "employee")!;
  expect(echoedEmployee.fields).toEqual(["*"]);

  const omitted = await service.saveProfile(ADMIN, {
    key,
    updatedAt: echoed.updatedAt,
    label: "Legacy",
    grants: [],
  });

  expect(omitted.grants).toEqual([]);
});

test("saves a plain document grant on a custom profile", async ({ orm, seed }) => {
  const service = permissionProfileService(orm);
  const { key } = await seed.permissionProfile({
    label: "HR",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });
  const stored = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  const grant = { object: "document", actions: ["read"], scope: "all" };

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt,
    label: "HR",
    grants: [grant],
  });

  const expected = { ...grant, key: expect.stringMatching(/^custom\./) as string };
  expect(saved.grants).toEqual([expected]);
  const profile = (await service.readProfiles(ADMIN)).find(({ key: k }) => k === key)!;
  expect(profile.grants).toEqual([expected]);
});

test.for([
  {
    name: "onlyRecords on an object without a property",
    grant: {
      object: "employee",
      actions: ["read"],
      scope: "all",
      onlyRecords: { category: ["certificates"] },
    },
    code: "not_allowed",
  },
  {
    name: "onlyRecords naming another property",
    grant: {
      object: "document",
      actions: ["read"],
      scope: "all",
      onlyRecords: { shared: ["true"] },
    },
    code: "not_allowed",
  },
  {
    name: "malformed onlyRecords",
    grant: {
      object: "document",
      actions: ["read"],
      scope: "all",
      onlyRecords: { category: [] },
    },
    code: "invalid",
  },
] as const)("refuses $name and stores nothing", async ({ grant, code }, { orm }) => {
  const service = permissionProfileService(orm);
  const before = await service.readProfiles(ADMIN);

  await expect(
    service.createProfile(ADMIN, { label: "HR", grants: [grant] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "grants.0.onlyRecords", code }],
  });

  expect(await service.readProfiles(ADMIN)).toEqual(before);
});
