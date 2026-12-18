import { expect, it } from "vitest";

import { parseCustomGrants, type PermissionCatalog, type StoredGrant } from "./customGrants";

const NI = "example.nationalInsuranceNumber";

const catalog: PermissionCatalog = {
  employee: {
    actions: ["create", "read", "update"],
    fields: ["firstName", "email", "jobTitle", "locationId", "managerId"],
    sensitiveFields: [NI],
  },
  document: {
    actions: ["read"],
    fields: [],
    sensitiveFields: [],
    property: { name: "category" },
  },
};

it("accepts onlyRecords naming the object's registered property", () => {
  const grant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["certificates"] },
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it("accepts onlyRecords with unknown values", () => {
  const grant = {
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["retired_category"] },
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it("refuses onlyRecords on an object with no property", () => {
  expect(() =>
    parseCustomGrants(
      [
        {
          object: "employee",
          actions: ["read"],
          scope: "all",
          onlyRecords: { category: ["certificates"] },
        },
      ],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.onlyRecords", code: "not_allowed" }],
    }),
  );
});

it("refuses onlyRecords naming a property other than the registered one", () => {
  expect(() =>
    parseCustomGrants(
      [
        {
          object: "document",
          actions: ["read"],
          scope: "all",
          onlyRecords: { shared: ["true"] },
        },
      ],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.onlyRecords", code: "not_allowed" }],
    }),
  );
});

it.each([
  { name: "null", onlyRecords: null },
  { name: "a list", onlyRecords: ["category"] },
  { name: "a string", onlyRecords: "category" },
  { name: "a value that is not a list", onlyRecords: { category: "x" } },
  { name: "an empty value list", onlyRecords: { category: [] } },
  { name: "a non-string value", onlyRecords: { category: [1] } },
  { name: "an empty string value", onlyRecords: { category: [""] } },
  { name: "a duplicate value", onlyRecords: { category: ["a", "a"] } },
  {
    name: "more than one key",
    onlyRecords: { category: ["certificates"], shared: ["true"] },
  },
])("refuses malformed onlyRecords: $name", ({ onlyRecords }) => {
  expect(() =>
    parseCustomGrants(
      [{ object: "document", actions: ["read"], scope: "all", onlyRecords }],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.onlyRecords", code: "invalid" }],
    }),
  );
});

it("echoes a stored grant on an object the catalog no longer offers", () => {
  const stored: StoredGrant[] = [
    { key: "gone.read.all", object: "gone_object", actions: ["read"], scope: "all" },
  ];
  const submitted = [{ object: "gone_object", actions: ["read"], scope: "all" }];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant that creates at self", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.create.self",
      object: "employee",
      actions: ["create"],
      scope: "self",
      fields: "*",
    },
  ];
  const submitted = [{ object: "employee", actions: ["create"], scope: "self", fields: "*" }];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant naming an inactive field", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.update.old",
      object: "employee",
      actions: ["update"],
      scope: "all",
      fields: ["inactiveField"],
      replaces: "employee.old",
    },
  ];
  const submitted = [
    { object: "employee", actions: ["update"], scope: "all", fields: ["inactiveField"] },
  ];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant whose onlyRecords is malformed", () => {
  const onlyRecords = { category: "certificates" } as unknown as StoredGrant["onlyRecords"];
  const stored: StoredGrant[] = [
    { key: "document.read.all", object: "document", actions: ["read"], scope: "all", onlyRecords },
  ];
  const submitted = [{ object: "document", actions: ["read"], scope: "all", onlyRecords }];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant whose onlyRecords is null", () => {
  const onlyRecords = null as unknown as StoredGrant["onlyRecords"];
  const stored: StoredGrant[] = [
    { key: "document.read.all", object: "document", actions: ["read"], scope: "all", onlyRecords },
  ];
  const submitted = [{ object: "document", actions: ["read"], scope: "all", onlyRecords }];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant whose fields is a literal wildcard list", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.update.all",
      object: "employee",
      actions: ["update"],
      scope: "all",
      fields: ["*"],
    },
  ];
  const submitted = [{ object: "employee", actions: ["update"], scope: "all", fields: ["*"] }];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("echoes a stored grant with reordered actions and onlyRecords values", () => {
  const stored: StoredGrant[] = [
    {
      key: "document.read.all",
      object: "document",
      actions: ["read", "update"],
      scope: "all",
      fields: ["title", "category"],
      onlyRecords: { category: ["performance_review", "certificates"] },
    },
  ];
  const submitted = [
    {
      object: "document",
      actions: ["update", "read"],
      scope: "all",
      fields: ["category", "title"],
      onlyRecords: { category: ["certificates", "performance_review"] },
    },
  ];

  expect(parseCustomGrants(submitted, catalog, stored)).toEqual(submitted);
});

it("does not echo a stored grant with a different scope", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.create.all",
      object: "employee",
      actions: ["create"],
      scope: "all",
      fields: "*",
    },
  ];

  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["create"], scope: "self", fields: "*" }],
      catalog,
      stored,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.scope", code: "not_allowed" }],
    }),
  );
});

it("does not echo a stored grant with different onlyRecords values", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.read.all",
      object: "employee",
      actions: ["read"],
      scope: "all",
      onlyRecords: { category: ["certificates"] },
    },
  ];

  expect(() =>
    parseCustomGrants(
      [
        {
          object: "employee",
          actions: ["read"],
          scope: "all",
          onlyRecords: { category: ["contract"] },
        },
      ],
      catalog,
      stored,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.onlyRecords", code: "not_allowed" }],
    }),
  );
});

it("does not echo a stored grant with different fields", () => {
  const stored: StoredGrant[] = [
    {
      key: "employee.update.all",
      object: "employee",
      actions: ["update"],
      scope: "all",
      fields: "*",
    },
  ];

  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["update"], scope: "all", fields: ["nope"] }],
      catalog,
      stored,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "invalid" }],
    }),
  );
});
