import type { Orm, Transact } from "@getbroccoli/sdk/db";
import {
  type Grant,
  PERMISSION_PROFILES,
  type ProfileDefinitions,
} from "@getbroccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  createLogger,
  createRecordHistoryReaderService,
  customFieldsService,
  EMPLOYEE,
  EMPLOYEE_GRID,
  EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  EXAMPLE_PROFILES,
  expect,
  permissionProfileService,
  permissionsModule,
  readProfileDefinitions,
  test,
} from "#test/support";

const WITHOUT_REPORTS_EDIT = PERMISSION_PROFILES.EMPLOYEE.grants.filter(
  (grant) => grant.key !== "employee.update.reports",
);

/** A grant of a module this build does not load, on an object the editor's catalog lacks. */
const MODULE_GRANT: Grant = {
  key: "example.read.self",
  object: "example",
  actions: ["read"],
  scope: "self",
};

/** The profiles once that module loads again, giving Employee its grant. */
const WITH_MODULE_GRANT: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  EMPLOYEE: {
    ...PERMISSION_PROFILES.EMPLOYEE,
    grants: [...PERMISSION_PROFILES.EMPLOYEE.grants, MODULE_GRANT],
  },
};

test("saving Employee without All reports Edit removes that grant", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  const saved = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });

  expect(saved.grants).toEqual(WITHOUT_REPORTS_EDIT);
});

test("removing Employee's all reports document restriction revokes it from the effective profiles", async ({
  orm,
  transact,
}) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  const submitted = EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT.filter(
    (grant) => !(grant.object === "document" && grant.scope === "all_reports"),
  );

  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: submitted,
  });

  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  const documentScopes = definitions.EMPLOYEE.grants
    .filter(({ object }) => object === "document")
    .map(({ scope }) => scope);
  expect(documentScopes).not.toContain("all_reports");
  expect(documentScopes).toContain("self");

  const listed = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  expect(listed.codeGrants.map(({ key }) => key)).toContain("document.read.reports");

  const { edges } = await history.readHistory(ADMIN, "permission_profile", "EMPLOYEE", {});
  expect(edges).toMatchObject([
    {
      node: {
        recordId: "EMPLOYEE",
        operation: "UPDATED",
        changes: [
          {
            field: "grants",
            oldValue: expect.stringContaining(
              "View document (all reports): onlyRecords category: certificates, performance_review",
            ) as string,
            newValue: expect.not.stringContaining(
              "View document (all reports): onlyRecords category: certificates, performance_review",
            ) as string,
          },
        ],
      },
    },
  ]);
});

test("saving code's grid resets Employee to code's grants", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;
  const edited = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });

  const reset = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt: edited.updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID,
  });

  expect(reset.grants).toEqual(PERMISSION_PROFILES.EMPLOYEE.grants);
});

test("lists code's grants beside a built-in's effective grants", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });

  const profiles = await permissionProfileService(orm).readProfiles(ADMIN);

  expect(profiles.find(({ key }) => key === "EMPLOYEE")).toMatchObject({
    grants: WITHOUT_REPORTS_EDIT,
    codeGrants: PERMISSION_PROFILES.EMPLOYEE.grants,
  });
});

test("lists no code grants for a custom profile", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();

  const profiles = await permissionProfileService(orm).readProfiles(ADMIN);

  expect(profiles.find((profile) => profile.key === key)?.codeGrants).toEqual([]);
});

test("a second first save of Employee gets a conflict", async ({ orm, transact }) => {
  const competing = permissionProfileService(orm);
  const { updatedAt } = (await competing.readProfiles(ADMIN)).find(
    ({ key }) => key === "EMPLOYEE",
  )!;
  const input = { key: "EMPLOYEE", updatedAt, label: "Employee", grants: EMPLOYEE_GRID };
  let raced = false;
  const racing = permissionProfileService(orm, {
    async transact(work, options) {
      // Another admin saves Employee for the first time before this save writes.
      if (!raced) {
        raced = true;
        await competing.saveProfile(ADMIN, {
          ...input,
          grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
        });
      }
      return transact(work, options);
    },
  });

  await expect(racing.saveProfile(ADMIN, input)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Someone changed this profile; reload to see their changes",
  });
});

test("refuses saving a module profile", async ({ orm }) => {
  await expect(
    permissionProfileService(orm, { profiles: EXAMPLE_PROFILES }).saveProfile(ADMIN, {
      key: "example.DISPATCHER",
      updatedAt: "1970-01-01T00:00:00.000Z",
      label: "Dispatcher",
      grants: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "key", code: "not_allowed" }],
  });
});

test("refuses renaming a built-in profile", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;

  await expect(
    service.saveProfile(ADMIN, { key: "ADMIN", updatedAt, label: "Boss", grants: [] }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "not_allowed" }],
  });
});

test("refuses describing a built-in profile", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;

  await expect(
    service.saveProfile(ADMIN, {
      key: "ADMIN",
      updatedAt,
      label: "Admin",
      description: "Runs everything",
      grants: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "description", code: "not_allowed" }],
  });
});

test("refuses deleting Admin", async ({ orm }) => {
  await expect(
    permissionProfileService(orm).deleteProfile(ADMIN, { key: "ADMIN" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "key", code: "not_allowed" }],
  });
});

test("refuses saving a built-in profile for a caller without MANAGE_PERMISSIONS", async ({
  orm,
}) => {
  await expect(
    permissionProfileService(orm).saveProfile(EMPLOYEE, {
      key: "EMPLOYEE",
      updatedAt: "1970-01-01T00:00:00.000Z",
      label: "Employee",
      grants: [],
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses saving a built-in profile while acting as an admin", async ({ orm, seed }) => {
  const { id: employeeId } = await seed.employee();
  const acting = actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });

  await expect(
    permissionProfileService(orm).saveProfile(acting, {
      key: "EMPLOYEE",
      updatedAt: "1970-01-01T00:00:00.000Z",
      label: "Employee",
      grants: [],
    }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("records a built-in save's grant change on the profile", async ({ orm, transact }) => {
  const service = permissionProfileService(orm);
  const history = profileHistory(orm, transact);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });

  const { edges } = await history.readHistory(ADMIN, "permission_profile", "EMPLOYEE", {});
  expect(edges).toMatchObject([
    {
      node: {
        recordId: "EMPLOYEE",
        operation: "UPDATED",
        changes: [
          {
            field: "grants",
            oldValue: expect.stringContaining(
              "Edit employee (all reports): firstName, lastName, avatar, jobTitle",
            ) as string,
            newValue: expect.not.stringContaining("Edit employee (all reports)") as string,
          },
        ],
      },
    },
  ]);
});

test("duplicating an edited Employee copies its effective grants", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });

  const copy = await permissionProfileService(orm).duplicateProfile(ADMIN, { key: "EMPLOYEE" });

  // A copy holds no core grant such as bank_account.
  expect(copy.grants.map(({ object, actions, scope }) => ({ object, actions, scope }))).toEqual(
    WITHOUT_REPORTS_EDIT.filter(({ object }) => object !== "bank_account").map(
      ({ object, actions, scope }) => ({ object, actions, scope }),
    ),
  );
});

test("narrowing Admin leaves the editor's objects unchanged", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const before = await service.readObjects(ADMIN);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "ADMIN")!;

  await service.saveProfile(ADMIN, {
    key: "ADMIN",
    updatedAt,
    label: "Admin",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });

  expect(await service.readObjects(ADMIN)).toEqual(before);
});

test("a built-in save keeps a removed key code does not have now", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", removed: [MODULE_GRANT.key] });
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });

  const withModule = await permissionProfileService(orm, {
    profiles: WITH_MODULE_GRANT,
  }).readProfiles(ADMIN);
  expect(withModule.find(({ key }) => key === "EMPLOYEE")?.grants).toEqual(WITHOUT_REPORTS_EDIT);
});

test("a built-in save keeps an added grant on an object the editor does not offer when echoed", async ({
  orm,
  seed,
}) => {
  const added = { ...MODULE_GRANT, key: "custom.example", scope: "all" as const };
  const addedInput = { object: added.object, actions: added.actions, scope: added.scope };
  await seed.builtInProfile({ key: "EMPLOYEE", added: [added] });
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  const saved = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: [...EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT, addedInput],
  });

  expect(saved.grants).toContainEqual(
    expect.objectContaining({ object: "example", actions: ["read"], scope: "all" }),
  );
  expect(saved.grants.filter(({ object }) => object !== "example")).toEqual(WITHOUT_REPORTS_EDIT);
});

test("a built-in save removes an added grant the complete list omits", async ({ orm, seed }) => {
  const added = { ...MODULE_GRANT, key: "custom.example", scope: "all" as const };
  await seed.builtInProfile({ key: "EMPLOYEE", added: [added] });
  const service = permissionProfileService(orm);
  const { updatedAt } = (await service.readProfiles(ADMIN)).find(({ key }) => key === "EMPLOYEE")!;

  const saved = await service.saveProfile(ADMIN, {
    key: "EMPLOYEE",
    updatedAt,
    label: "Employee",
    grants: EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
  });

  expect(saved.grants.map(({ object }) => object)).not.toContain("example");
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
