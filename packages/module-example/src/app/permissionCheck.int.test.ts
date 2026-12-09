import { vi } from "vitest";

import {
  ADMIN,
  assembleProfiles,
  createLogger,
  createRecordHistoryReaderService,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  expect,
  permissionCheckService,
  readProfileDefinitions,
  recordsHandle,
  seedItem,
  signedIn,
  test,
} from "#test/support";

test("answers no to the Coordinator editing an item's notes, as the real edit does, and agrees with itself", async ({
  orm,
  seed,
}) => {
  const module = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  const profiles = assembleProfiles(
    [
      {
        id: "acme.example",
        permissions: module.permissions,
        objects: ["acme.example.item", "acme.example.asset"],
      },
    ],
    [],
  );
  const anaUser = await seed.user({
    email: "ana@example.com",
    permissionProfiles: ["acme.example.COORDINATOR"],
  });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const carl = await seed.employee({ firstName: "Carl" });
  const item = await seedItem(orm, { reference: "I-1", assigneeId: carl.id });
  const logger = createLogger("silent");
  const warn = vi.spyOn(logger, "warn");

  const check = await permissionCheckService(orm, {
    logger,
    profiles,
    recordTypes: () => ({ ...module.recordTypes, employee: employeeRecordType(orm) }),
  }).checkPermission(ADMIN, {
    personId: ana.id,
    action: "update",
    object: "acme.example.item",
    field: "notes",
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
    "acme.example.Item",
    [item],
  );
  expect(access.get(item)!.editableFields).not.toContain("notes");
  expect(warn).not.toHaveBeenCalled();
});
