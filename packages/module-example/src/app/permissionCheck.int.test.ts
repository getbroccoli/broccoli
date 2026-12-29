import {
  ADMIN,
  createRecordHistoryReaderService,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  exampleProfiles,
  expect,
  permissionCheckService,
  readProfileDefinitions,
  recordsHandle,
  seedAsset,
  signedIn,
  test,
} from "#test/support";

test("answers no to the Coordinator renaming an asset, as the real edit does, and agrees with itself", async ({
  orm,
  seed,
}) => {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const profiles = exampleProfiles(module);
  const anaUser = await seed.user({
    email: "ana@example.com",
    permissionProfiles: ["acme.example.COORDINATOR"],
  });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const carl = await seed.employee({ firstName: "Carl" });
  const asset = await seedAsset(orm, { name: "Laptop" });

  const check = await permissionCheckService(orm, {
    profiles,
    recordTypes: () => ({ ...module.recordTypes, employee: employeeRecordType(orm) }),
  }).checkPermission(ADMIN, {
    personId: ana.id,
    action: "update",
    object: "acme.example.asset",
    field: "name",
    subjectId: carl.id,
  });

  expect(check).toEqual({
    allowed: false,
    reason: "REFUSED_NO_GRANT",
    profile: null,
    scopes: [],
    removedGrant: null,
  });
  const asAna = signedIn(orm, {
    employeeId: ana.id,
    profiles: ["EMPLOYEE", "acme.example.COORDINATOR"],
    definitions: await readProfileDefinitions(orm, profiles),
  });
  const access = await createRecordHistoryReaderService(orm, module.recordTypes).readAccess(
    asAna,
    "acme.example.Asset",
    [asset],
  );
  expect(access.get(asset)!.editableFields).not.toContain("name");
});
