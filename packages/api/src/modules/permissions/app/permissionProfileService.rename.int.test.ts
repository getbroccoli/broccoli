import {
  actingAs,
  ADMIN,
  employeeServices,
  expect,
  permissionProfileService,
  signedIn,
  test,
} from "#test/support";
import { permissionProfilesRepository } from "../../../core/security";

test("renames a profile without changing its key, holders or stored grants", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({
    grants: [
      {
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["jobTitle"],
        sensitiveFields: ["example.salary"],
      },
      { object: "retired.thing", actions: ["read"], scope: "all" },
    ],
  });
  const anaUser = await seed.user({ email: "ana@example.com", permissionProfiles: [key] });
  const ana = await seed.employee({ firstName: "Ana", userId: anaUser.id });
  const service = permissionProfileService(orm);
  const stored = (await permissionProfilesRepository(orm).find(key))!;

  const renamed = await service.saveProfile(ADMIN, {
    key,
    updatedAt: stored.updatedAt.toISOString(),
    label: "People ops",
    description: "People team",
  });

  expect(renamed).toMatchObject({ key, label: "People ops", description: "People team" });
  expect(await permissionProfilesRepository(orm).find(key)).toMatchObject({
    label: "People ops",
    description: "People team",
    added: stored.added,
  });
  expect(await employeeServices(orm).readPermissionProfiles(ADMIN, [ana.id])).toEqual(
    new Map([[ana.id, ["EMPLOYEE", key]]]),
  );
});

test("keeps a copy's time off create and document restrictions on a complete save", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "EMPLOYEE" });
  const grants = copy.grants.map(
    ({ object, actions, scope, fields, sensitiveFields, onlyRecords }) => ({
      object,
      actions,
      scope,
      fields,
      sensitiveFields,
      onlyRecords,
    }),
  );

  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: [...grants, { object: "terms", actions: ["read"], scope: "self" }],
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const actionsAt = (object: string, scope: string) =>
    stored?.added
      .filter((grant) => grant.object === object && grant.scope === scope)
      .flatMap(({ actions }) => actions)
      .toSorted();
  expect(actionsAt("time_off", "self")).toEqual(["create", "delete", "read"]);
  expect(actionsAt("terms", "self")).toEqual(["read"]);
  const documentRestrictions = (
    list: readonly { object: string; scope: string; onlyRecords?: unknown }[],
  ) =>
    list
      .filter(({ object }) => object === "document")
      .map(({ scope, onlyRecords }) => ({ scope, onlyRecords }))
      .toSorted((left, right) => left.scope.localeCompare(right.scope));
  expect(documentRestrictions(stored?.added ?? [])).toEqual(documentRestrictions(copy.grants));
});

test("removes a copy's time_off create grant when the complete list omits it", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "EMPLOYEE" });
  const grants = copy.grants
    .filter(({ object, actions }) => !(object === "time_off" && actions.includes("create")))
    .map(({ object, actions, scope, fields, sensitiveFields, onlyRecords }) => ({
      object,
      actions,
      scope,
      fields,
      sensitiveFields,
      onlyRecords,
    }));

  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants,
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const actionsAtSelf = stored?.added
    .filter(({ object, scope }) => object === "time_off" && scope === "self")
    .flatMap(({ actions }) => actions);
  expect(actionsAtSelf).not.toContain("create");
});

test("refuses renaming a profile to a taken label, ignoring case", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile();
  await seed.permissionProfile({ label: "Payroll" });
  const service = permissionProfileService(orm);
  const before = await service.readProfiles(ADMIN);
  const { updatedAt } = before.find((profile) => profile.key === key)!;

  await expect(
    service.saveProfile(ADMIN, { key, updatedAt, label: "payroll" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "label", code: "taken" }],
  });

  expect(await service.readProfiles(ADMIN)).toEqual(before);
});

test.for(["without MANAGE_PERMISSIONS", "acting as an admin"] as const)(
  "refuses a metadata-only save for someone %s",
  async (caller, { orm, seed }) => {
    const { key } = await seed.permissionProfile();
    const { id: employeeId } = await seed.employee();
    const ctx =
      caller === "without MANAGE_PERMISSIONS"
        ? signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] })
        : actingAs(orm, { actor: ADMIN, employeeId, profiles: ["ADMIN"] });
    const service = permissionProfileService(orm);
    const before = await service.readProfiles(ADMIN);
    const { updatedAt } = before.find((profile) => profile.key === key)!;

    await expect(
      service.saveProfile(ctx, { key, updatedAt, label: "People ops" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    expect(await service.readProfiles(ADMIN)).toEqual(before);
  },
);
