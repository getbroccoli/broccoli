import { ADMIN, expect, permissionProfileService, test } from "#test/support";

test("lists employee's ordinary editable fields, without labels, in the catalog", async ({
  orm,
}) => {
  const objects = await permissionProfileService(orm).readObjects(ADMIN);

  expect(objects.find(({ object }) => object === "employee")?.fields).toEqual(
    [
      "firstName",
      "lastName",
      "email",
      "jobTitle",
      "locationId",
      "departmentId",
      "startDate",
      "managerId",
      "avatar",
    ].map((name) => ({ name, label: null, sensitive: false })),
  );
});

test("lists no fields for an object without a record type", async ({ orm }) => {
  const objects = await permissionProfileService(orm).readObjects(ADMIN);

  expect(objects.find(({ object }) => object === "time_off")?.fields).toEqual([]);
});

test("saves a named field list and reads it back unchanged", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const grant = {
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["jobTitle", "locationId"],
  };

  const { key } = await service.createProfile(ADMIN, { label: "HR", grants: [grant] });

  const profile = (await service.readProfiles(ADMIN)).find((one) => one.key === key)!;
  expect(profile.grants).toEqual([{ ...grant, key: expect.stringMatching(/^custom\./) as string }]);
});

test("replaces stored field limits with the submitted ones on save", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const created = await service.createProfile(ADMIN, {
    label: "HR",
    grants: [
      { object: "employee", actions: ["update"], scope: "all_reports", fields: ["jobTitle"] },
    ],
  });

  const saved = await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: created.updatedAt,
    label: "HR",
    grants: [{ object: "employee", actions: ["update"], scope: "all_reports", fields: "*" }],
  });

  expect(saved.grants).toEqual([
    {
      key: expect.stringMatching(/^custom\./) as string,
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: "*",
    },
  ]);
});

test("keeps a copy of Employee as it was when the editor saves it unchanged", async ({ orm }) => {
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "EMPLOYEE" });
  // The grid offers Add on the Everyone row only, so it never sends Employee's own time off Add.
  const editorGrants = copy.grants
    .filter(({ actions, scope }) => scope === "all" || !actions.includes("create"))
    .map(({ object, actions, scope, fields, sensitiveFields }) => ({
      object,
      actions,
      scope,
      fields,
      sensitiveFields,
    }));

  const saved = await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: editorGrants,
  });

  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["firstName", "lastName", "avatar", "jobTitle"],
  });
  expect(saved.grants).toHaveLength(copy.grants.length);
  const history = await service.readProfileHistory(ADMIN, { key: copy.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});
