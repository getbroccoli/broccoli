import type { PermissionObject } from "@broccoli/sdk/security";

import {
  actingAs,
  ADMIN,
  assembleProfiles,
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

test("keeps ordinary and sensitive field restrictions on an unchanged grid grant", async ({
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
    ],
  });
  const service = permissionProfileService(orm);
  const source = (await service.readProfiles(ADMIN)).find((profile) => profile.key === key)!;

  const saved = await service.saveProfile(ADMIN, {
    key,
    updatedAt: source.updatedAt,
    label: source.label,
    grants: [
      { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
      { object: "employee", actions: ["read"], scope: "all" },
    ],
  });

  expect(saved.grants.find(({ actions }) => actions.includes("update"))).toMatchObject({
    object: "employee",
    actions: ["update"],
    scope: "direct_reports",
    fields: ["jobTitle"],
    sensitiveFields: ["example.salary"],
  });
});

test("keeps a copied grant's field restrictions when the grid splits its actions", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({
    grants: [
      {
        object: "employee",
        actions: ["read", "update"],
        scope: "direct_reports",
        fields: ["firstName"],
        sensitiveFields: ["example.salary"],
      },
    ],
  });
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key });

  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: [
      { object: "employee", actions: ["read"], scope: "direct_reports" },
      { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
      { object: "working_pattern", actions: ["read"], scope: "all" },
    ],
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const employeeGrants = stored?.added.filter(({ object }) => object === "employee");
  expect(employeeGrants?.find(({ actions }) => actions.includes("update"))).toMatchObject({
    scope: "direct_reports",
    fields: ["firstName"],
    sensitiveFields: ["example.salary"],
  });
  expect(employeeGrants?.find(({ actions }) => actions.includes("read"))).toMatchObject({
    scope: "direct_reports",
    sensitiveFields: ["example.salary"],
  });
});

test("keeps a copied module grant without ordinary fields after an unrelated grid edit", async ({
  orm,
}) => {
  const key = "example.DISPATCHER";
  const object = "example.job";
  const field = "example.cost";
  const profiles = assembleProfiles(
    [
      {
        id: "example",
        objects: [object],
        permissions: {
          profiles: [
            {
              key,
              label: "Dispatcher",
              description: "Plans jobs.",
              grants: [
                {
                  key: "example.jobs.cost",
                  object,
                  actions: ["read", "update"],
                  scope: "all",
                  sensitiveFields: [field],
                },
              ],
            },
          ],
        },
      },
    ],
    [{ id: field, module: "example", object: object as PermissionObject, sensitive: true }],
  );
  const service = permissionProfileService(orm, { profiles });
  const copy = await service.duplicateProfile(ADMIN, { key });

  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: [
      { object, actions: ["read"], scope: "all" },
      { object, actions: ["update"], scope: "all", fields: "*" },
      { object: "working_pattern", actions: ["read"], scope: "all" },
    ],
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const editGrant = stored?.added.find(
    (grant) => grant.object === object && grant.actions.includes("update"),
  );
  expect(editGrant).toMatchObject({ sensitiveFields: [field] });
  expect(editGrant).not.toHaveProperty("fields");
});

test("keeps a copied module profile's field limits when the grid groups its actions", async ({
  orm,
}) => {
  const key = "example.DISPATCHER";
  const object = "example.job";
  const field = "example.title";
  const profiles = assembleProfiles(
    [
      {
        id: "example",
        objects: [object],
        permissions: {
          profiles: [
            {
              key,
              label: "Dispatcher",
              description: "Plans jobs.",
              grants: ["create", "update"].map((action) => ({
                key: `example.jobs.${action}`,
                object,
                actions: [action],
                scope: "all",
                fields: [field],
              })),
            },
          ],
        },
      },
    ],
    [{ id: field, module: "example", object: object as PermissionObject, sensitive: false }],
  );
  const service = permissionProfileService(orm, { profiles });
  const copy = await service.duplicateProfile(ADMIN, { key });

  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: [
      { object, actions: ["create", "update"], scope: "all", fields: "*" },
      { object: "working_pattern", actions: ["read"], scope: "all" },
    ],
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const jobActions = stored?.added
    .filter((grant) => grant.object === object)
    .flatMap(({ actions, scope, fields }) => actions.map((action) => ({ action, scope, fields })));
  expect(jobActions?.toSorted((left, right) => left.action.localeCompare(right.action))).toEqual([
    { action: "create", scope: "all", fields: [field] },
    { action: "update", scope: "all", fields: [field] },
  ]);
});

test("keeps a copied Employee grant to add their own time off, which the grid cannot show, on a grid save", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "EMPLOYEE" });

  // The grid offers Add on the All row only, so it sends Employee's grants without time_off create at self.
  await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: [
      { object: "employee", actions: ["read"], scope: "all" },
      { object: "employee", actions: ["update"], scope: "self", fields: "*" },
      { object: "employee", actions: ["act_as"], scope: "direct_reports" },
      { object: "employee", actions: ["update"], scope: "all_reports", fields: "*" },
      { object: "working_pattern", actions: ["read"], scope: "self" },
      { object: "working_pattern", actions: ["read"], scope: "all_reports" },
      { object: "time_off", actions: ["read", "delete"], scope: "self" },
      { object: "time_off", actions: ["read"], scope: "all_reports" },
      { object: "terms", actions: ["read"], scope: "self" },
    ],
  });

  const stored = await permissionProfilesRepository(orm).find(copy.key);
  const actionsAt = (object: string, scope: string) =>
    stored?.added
      .filter((grant) => grant.object === object && grant.scope === scope)
      .flatMap(({ actions }) => actions)
      .toSorted();
  expect(actionsAt("time_off", "self")).toEqual(["create", "delete", "read"]);
  expect(actionsAt("terms", "self")).toEqual(["read"]);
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
