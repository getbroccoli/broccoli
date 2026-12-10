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
  const offered = new Set((await service.readObjects(ADMIN)).map(({ object }) => object));
  // The grid sends only the objects it offers, and Add on the Everyone row only.
  const editorGrants = copy.grants
    .filter(({ object }) => offered.has(object))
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
  // Document grants are hidden from the grid; a save keeps them narrowed to their categories.
  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates", "performance_review"] },
  });
  expect(saved.grants).toHaveLength(copy.grants.length);
  const history = await service.readProfileHistory(ADMIN, { key: copy.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});
