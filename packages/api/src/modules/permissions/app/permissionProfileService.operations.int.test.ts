import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  assembleProfiles,
  createLogger,
  createRecordHistoryReaderService,
  customFieldsService,
  expect,
  permissionProfileService,
  permissionsModule,
  test,
} from "#test/support";

import { declaredOperations } from "../../../core/security";

/** Time off as its manifest declares its operation. */
const TIME_OFF = {
  // eslint-disable-next-line broccoli-modules/module-id -- the test declares a module manifest.
  id: "timeOff",
  permissions: {
    operations: [
      {
        key: "timeOff.MANAGE_SETTINGS",
        label: "Time off settings",
        description: "Change time off types and rules.",
      },
    ],
  },
};

const WITH_TIME_OFF = assembleProfiles([TIME_OFF], []);

function withTimeOff(orm: Orm) {
  return permissionProfileService(orm, {
    profiles: WITH_TIME_OFF,
    declaredOperations: declaredOperations([TIME_OFF]),
  });
}

test("lists core operations first, then each module's with its label", async ({ orm }) => {
  expect(await withTimeOff(orm).readOperations(ADMIN)).toEqual([
    { key: "MANAGE_WORKSPACE", module: null, label: null, description: null },
    { key: "MANAGE_PERMISSIONS", module: null, label: null, description: null },
    { key: "MANAGE_MODULE_OPTIONS", module: null, label: null, description: null },
    { key: "MANAGE_LABELS", module: null, label: null, description: null },
    { key: "APPROVE_FOR_OTHERS", module: null, label: null, description: null },
    { key: "TURN_MODULES_ON_AND_OFF", module: null, label: null, description: null },
    { key: "employees.MANAGE_TERMS", module: "employees", label: null, description: null },
    { key: "documents.MANAGE_CATEGORIES", module: "documents", label: null, description: null },
    {
      key: "timeOff.MANAGE_SETTINGS",
      module: TIME_OFF.id,
      label: "Time off settings",
      description: "Change time off types and rules.",
    },
  ]);
});

test("creates a custom profile with its allowed operations", async ({ orm }) => {
  const service = withTimeOff(orm);

  const created = await service.createProfile(ADMIN, {
    label: "Time off coordinator",
    operations: ["timeOff.MANAGE_SETTINGS"],
  });

  expect(created.operations).toEqual(["timeOff.MANAGE_SETTINGS"]);
  expect((await service.readProfiles(ADMIN)).find(({ key }) => key === created.key)).toMatchObject({
    operations: ["timeOff.MANAGE_SETTINGS"],
    codeOperations: [],
  });
});

test("a save replaces the offered operations and keeps a stored one no module offers", async ({
  orm,
  seed,
}) => {
  const service = withTimeOff(orm);
  const { key } = await seed.permissionProfile({
    operations: ["MANAGE_WORKSPACE", "gone.MANAGE_X"],
  });
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    operations: ["timeOff.MANAGE_SETTINGS"],
  });

  expect(saved.operations).toEqual(["gone.MANAGE_X", "timeOff.MANAGE_SETTINGS"]);
});

test("a save without operations keeps the stored ones", async ({ orm, seed }) => {
  const service = withTimeOff(orm);
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  const saved = await service.saveProfile(ADMIN, { key, updatedAt, label: "HR" });

  expect(saved.operations).toEqual(["timeOff.MANAGE_SETTINGS"]);
});

test.for(["RESET_WORKSPACE", "DEVELOP_MODULES", "gone.MANAGE_X"])(
  "refuses saving the operation %s and writes nothing",
  async (operation, { orm, seed }) => {
    const service = withTimeOff(orm);
    const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });
    const stored = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

    await expect(
      service.saveProfile(ADMIN, {
        key,
        updatedAt: stored.updatedAt,
        label: "HR",
        operations: [operation],
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "operations", code: "not_allowed" }],
    });
    expect((await service.readProfiles(ADMIN)).find((profile) => profile.key === key)).toEqual(
      stored,
    );
  },
);

test("lists Admin's code operations beside its effective ones", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", operationsRemoved: ["MANAGE_PERMISSIONS"] });

  const admin = (await withTimeOff(orm).readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;

  expect(admin.codeOperations).toEqual(WITH_TIME_OFF.ADMIN.operations);
  expect(admin.operations).toEqual(
    WITH_TIME_OFF.ADMIN.operations.filter((operation) => operation !== "MANAGE_PERMISSIONS"),
  );
});

test("Admin saved without Manage permissions still gains an operation a module adds later", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;

  await service.saveProfile(ADMIN, {
    key: "ADMIN",
    updatedAt,
    label: "Admin",
    operations: PERMISSION_PROFILES.ADMIN.operations.filter(
      (operation) => operation !== "MANAGE_PERMISSIONS",
    ),
  });

  const admin = (await withTimeOff(orm).readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;
  expect(admin.operations).toEqual(
    WITH_TIME_OFF.ADMIN.operations.filter((operation) => operation !== "MANAGE_PERMISSIONS"),
  );
});

test("Employee saved with Terms allowed gains it", async ({ orm }) => {
  const service = withTimeOff(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  const saved = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    operations: ["employees.MANAGE_TERMS"],
  });

  expect(saved).toMatchObject({ operations: ["employees.MANAGE_TERMS"], codeOperations: [] });
});

test("records a save that changes only operations in one history line", async ({
  orm,
  seed,
  transact,
}) => {
  const service = withTimeOff(orm);
  const { key } = await seed.permissionProfile({ operations: ["MANAGE_WORKSPACE"] });
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    operations: ["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"],
  });

  const { edges } = await profileHistory(orm, transact).readHistory(
    ADMIN,
    "permission_profile",
    key,
    {},
  );
  expect(edges.map(({ node }) => node.changes)).toEqual([
    [
      {
        field: "operations",
        oldValue: "MANAGE_WORKSPACE",
        newValue: "MANAGE_WORKSPACE, timeOff.MANAGE_SETTINGS",
      },
    ],
  ]);
});

test("records nothing for a save that keeps the same operations", async ({
  orm,
  seed,
  transact,
}) => {
  const service = withTimeOff(orm);
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });
  const { updatedAt } = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  await service.saveProfile(ADMIN, {
    key,
    updatedAt,
    label: "HR",
    operations: ["timeOff.MANAGE_SETTINGS"],
  });

  const history = profileHistory(orm, transact);
  expect((await history.readHistory(ADMIN, "permission_profile", key, {})).edges).toEqual([]);
});

test("records a built-in save's operation change on the profile", async ({ orm, transact }) => {
  const service = withTimeOff(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    operations: ["employees.MANAGE_TERMS"],
  });

  const { edges } = await profileHistory(orm, transact).readHistory(
    ADMIN,
    "permission_profile",
    "EMPLOYEE",
    {},
  );
  expect(edges.map(({ node }) => node.changes)).toEqual([
    [{ field: "operations", oldValue: "No operations", newValue: "employees.MANAGE_TERMS" }],
  ]);
});

test("duplicating a custom profile copies none of its operations", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });

  const copy = await withTimeOff(orm).duplicateProfile(ADMIN, { key });

  expect(copy.operations).toEqual([]);
});

function profileHistory(orm: Orm, transact: Transact) {
  const { recordTypes } = permissionsModule({
    orm,
    transact,
    profiles: WITH_TIME_OFF,
    logger: createLogger("silent"),
    customFields: customFieldsService(orm, []),
    recordTypes: () => ({}),
  });
  return createRecordHistoryReaderService(orm, recordTypes ?? {});
}
