import {
  ADMIN,
  documentRecordTypeFor,
  employeeRecordType,
  expect,
  permissionProfileService,
  test,
} from "#test/support";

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
      "endDate",
      "managerId",
      "avatar",
    ].map((name) => ({ name, label: null, sensitive: false })),
  );
});

test("lists no fields for an object without a record type", async ({ orm }) => {
  const objects = await permissionProfileService(orm).readObjects(ADMIN);

  expect(objects.find(({ object }) => object === "time_off")?.fields).toEqual([]);
});

test("lists the document category property and labels, and no property for employee", async ({
  orm,
}) => {
  const service = permissionProfileService(orm, {
    recordTypes: () => ({
      employee: employeeRecordType(orm),
      document: documentRecordTypeFor(orm),
    }),
  });

  const objects = await service.readObjects(ADMIN);

  expect(objects.find(({ object }) => object === "document")?.property).toEqual({
    name: "category",
    values: expect.arrayContaining([
      { value: "contract", label: "Contract", sensitive: false },
      { value: "fit_notes", label: "Fit notes", sensitive: true },
    ]) as unknown,
  });
  expect(objects.find(({ object }) => object === "employee")?.property).toBeNull();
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
  const editorGrants = copy.grants.map(
    ({ object, actions, scope, fields, sensitiveFields, onlyRecords }) => ({
      object,
      actions,
      scope,
      fields,
      sensitiveFields,
      onlyRecords,
    }),
  );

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
  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates", "performance_review"] },
  });
  expect(saved.grants).toContainEqual({
    key: expect.stringMatching(/^custom\./) as string,
    object: "time_off",
    actions: ["create"],
    scope: "self",
  });
  expect(saved.grants).toHaveLength(copy.grants.length);
  const history = await service.readProfileHistory(ADMIN, { key: copy.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});

test("omitting a restricted document grant removes it and logs the grant change", async ({
  orm,
}) => {
  const service = permissionProfileService(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "EMPLOYEE" });
  const editorGrants = copy.grants
    .filter(({ object, scope }) => !(object === "document" && scope === "all_reports"))
    .map(({ object, actions, scope, fields, sensitiveFields, onlyRecords }) => ({
      object,
      actions,
      scope,
      fields,
      sensitiveFields,
      onlyRecords,
    }));

  const saved = await service.saveProfile(ADMIN, {
    key: copy.key,
    updatedAt: copy.updatedAt,
    label: copy.label,
    grants: editorGrants,
  });

  expect(saved.grants).not.toContainEqual(
    expect.objectContaining({
      object: "document",
      onlyRecords: { category: ["certificates", "performance_review"] },
    }),
  );
  expect(saved.grants).toContainEqual(
    expect.objectContaining({
      object: "document",
      actions: ["read"],
      scope: "self",
      onlyRecords: {
        category: expect.arrayContaining(["certificates", "performance_review"]) as unknown,
      },
    }),
  );
  const history = await service.readProfileHistory(ADMIN, { key: copy.key });
  expect(history.edges[0]?.node).toMatchObject({ operation: "UPDATED" });
  expect(history.edges[0]?.node.changes).toContainEqual({
    field: "grants",
    oldValue: expect.stringContaining(
      "onlyRecords category: certificates, performance_review",
    ) as string,
    newValue: expect.any(String) as string,
  });
});
