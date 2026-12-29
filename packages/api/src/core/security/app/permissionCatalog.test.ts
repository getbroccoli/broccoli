import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";
import {
  EXAMPLE_REGISTRATION,
  EXAMPLE_SHARED_VALUES,
  sharedExampleRegistration,
} from "#test/support";

import { permissionCatalog, permissionObjectProperty } from "./permissionCatalog";

it("offers document from Admin's grants with its actions", () => {
  expect(permissionCatalog(PERMISSION_PROFILES, {}).document).toEqual({
    actions: ["create", "read", "update", "delete"],
    fields: [],
    sensitiveFields: [],
  });
});

it("gives an object without a registered property no property", () => {
  expect(permissionCatalog(PERMISSION_PROFILES, {})).not.toHaveProperty("time_off.property");
});

it("gives a permission object the static property its record type registers", () => {
  const recordTypes = { example: sharedExampleRegistration(new Map(), new Map()) };

  expect(permissionObjectProperty(recordTypes, "example")).toEqual({
    name: "shared",
    values: EXAMPLE_SHARED_VALUES,
  });
});

it("keeps the live loader of the document property", () => {
  const example = sharedExampleRegistration(new Map(), new Map());
  const loadValues = () => Promise.resolve(EXAMPLE_SHARED_VALUES);
  const recordTypes = {
    document: {
      ...example,
      permissions: { ...example.permissions, object: "document" as const },
      property: {
        ...example.property,
        name: "category",
        values: undefined,
        loadValues,
      },
    },
  };

  expect(permissionObjectProperty(recordTypes, "document")).toMatchObject({
    name: "category",
    loadValues,
  });
});

it("returns the same property for compatible registrations in either order", () => {
  const example = sharedExampleRegistration(new Map(), new Map());
  const other_example = {
    ...example,
    property: {
      ...example.property,
      values: EXAMPLE_SHARED_VALUES.map((value) => ({ ...value })),
      loadValues: undefined,
    },
  };

  expect(permissionObjectProperty({ example, other_example }, "example")).toEqual(
    permissionObjectProperty({ other_example, example }, "example"),
  );
});

it("refuses incompatible properties for one permission object in either order", () => {
  const example = sharedExampleRegistration(new Map(), new Map());
  const other_example = { ...example, property: { ...example.property, name: "visibility" } };

  expect
    .soft(() => permissionObjectProperty({ example, other_example }, "example"))
    .toThrow(/example/);
  expect(() => permissionObjectProperty({ other_example, example }, "example")).toThrow(/example/);
});

it("keeps a property object offered when Employee and Admin narrow it by onlyRecords", () => {
  const plainRead = {
    key: "example.read.all",
    object: "example",
    actions: ["read"],
    scope: "all",
  } as const;
  const definitions = {
    ...PERMISSION_PROFILES,
    EMPLOYEE: {
      ...PERMISSION_PROFILES.EMPLOYEE,
      grants: [
        ...PERMISSION_PROFILES.EMPLOYEE.grants,
        { ...plainRead, key: "example.read.unshared", onlyRecords: { shared: ["false"] } },
      ],
    },
    ADMIN: {
      ...PERMISSION_PROFILES.ADMIN,
      grants: [
        ...PERMISSION_PROFILES.ADMIN.grants,
        { ...plainRead, onlyRecords: { shared: ["true"] } },
      ],
    },
  };
  const example = sharedExampleRegistration(new Map(), new Map());

  expect(permissionCatalog(definitions, { example })).toMatchObject({
    example: { actions: ["read"], property: { name: "shared" } },
  });
});

it.each([
  ["no record type", {}],
  ["a record type without a property", { example: EXAMPLE_REGISTRATION }],
])("gives a permission object with %s no property", (_, recordTypes) => {
  expect(permissionObjectProperty(recordTypes, "example")).toBeNull();
});

it("offers no bank_account object", () => {
  expect(permissionCatalog(PERMISSION_PROFILES, {})).not.toHaveProperty("bank_account");
});
