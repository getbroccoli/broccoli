import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  ADMIN,
  documentRecordTypeFor,
  employeeRecordType,
  expect,
  permissionProfileService,
  readProfileDefinitions,
  test,
} from "#test/support";

function serviceOn(orm: Orm) {
  return permissionProfileService(orm, {
    recordTypes: () => ({
      employee: employeeRecordType(orm),
      document: documentRecordTypeFor(orm),
    }),
  });
}

test("stores and reads back a document grant restricted to categories", async ({ orm }) => {
  const service = serviceOn(orm);
  const grant = {
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates", "performance_review"] },
  };

  const created = await service.createProfile(ADMIN, { label: "HR", grants: [grant] });

  const stored = { ...grant, key: expect.stringMatching(/^custom\./) as string };
  expect(created.grants).toEqual([stored]);
  const profile = (await service.readProfiles(ADMIN)).find(({ key }) => key === created.key)!;
  expect(profile.grants).toEqual([stored]);
  const history = await service.readProfileHistory(ADMIN, { key: created.key });
  expect(history.edges.map(({ node }) => node.operation)).toEqual(["CREATED"]);
});

test("logs a changed document restriction and ignores onlyRecords value order on save", async ({
  orm,
}) => {
  const service = serviceOn(orm);
  const grant = {
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates"] },
  };
  const created = await service.createProfile(ADMIN, { label: "HR", grants: [grant] });
  const saved = await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: created.updatedAt,
    label: created.label,
    grants: [
      {
        ...grant,
        onlyRecords: { category: ["certificates", "performance_review"] },
      },
    ],
  });

  const afterChange = await service.readProfileHistory(ADMIN, { key: created.key });
  expect(afterChange.edges[0]?.node).toMatchObject({ operation: "UPDATED" });
  expect(afterChange.edges[0]?.node.changes).toContainEqual({
    field: "grants",
    oldValue: expect.stringContaining("onlyRecords category: certificates") as string,
    newValue: expect.stringContaining(
      "onlyRecords category: certificates, performance_review",
    ) as string,
  });

  await service.saveProfile(ADMIN, {
    key: created.key,
    updatedAt: saved.updatedAt,
    label: created.label,
    grants: [
      {
        ...grant,
        onlyRecords: { category: ["performance_review", "certificates"] },
      },
    ],
  });

  const afterReorder = await service.readProfileHistory(ADMIN, { key: created.key });
  expect(afterReorder.edges).toHaveLength(afterChange.edges.length);
  expect(afterReorder.edges.map(({ node }) => node.operation)).toEqual(
    afterChange.edges.map(({ node }) => node.operation),
  );
});

test("removing an Admin copy's sensitive document grant leaves only the plain grant", async ({
  orm,
}) => {
  const service = serviceOn(orm);
  const copy = await service.duplicateProfile(ADMIN, { key: "ADMIN" });
  const sensitiveCategories = ["right_to_work", "identity", "fit_notes", "disciplinary"];
  expect(
    copy.grants.find(
      ({ object, onlyRecords }) => object === "document" && onlyRecords === undefined,
    ),
  ).toBeDefined();
  expect(copy.grants).toContainEqual(
    expect.objectContaining({
      object: "document",
      onlyRecords: { category: sensitiveCategories },
    }),
  );
  const grants = copy.grants
    .filter(({ object, onlyRecords }) => !(object === "document" && onlyRecords !== undefined))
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
    grants,
  });

  const savedDocument = saved.grants.filter(({ object }) => object === "document");
  expect(savedDocument).toHaveLength(1);
  expect(savedDocument[0]).toMatchObject({
    object: "document",
    actions: ["create", "read", "update", "delete"],
    scope: "all",
  });
  expect(savedDocument[0]?.onlyRecords).toBeUndefined();
  const definitions = await readProfileDefinitions(orm, PERMISSION_PROFILES);
  expect(
    (definitions[copy.key]?.grants ?? []).filter(
      ({ object, onlyRecords }) => object === "document" && onlyRecords !== undefined,
    ),
  ).toEqual([]);
});
