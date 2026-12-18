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

it("parses a known object, action and scope into a grant without a key", () => {
  expect(
    parseCustomGrants([{ object: "employee", actions: ["read"], scope: "all" }], catalog),
  ).toEqual([{ object: "employee", actions: ["read"], scope: "all" }]);
});

it("accepts delete without fields", () => {
  const grant = { object: "employee", actions: ["delete"], scope: "all" };

  expect(
    parseCustomGrants([grant], {
      employee: { actions: ["delete"], fields: [], sensitiveFields: [] },
    }),
  ).toEqual([grant]);
});

it('accepts fields "*" for a write action', () => {
  expect(
    parseCustomGrants(
      [{ object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" }],
      catalog,
    ),
  ).toEqual([{ object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" }]);
});

it.each(["update", "create"])("refuses %s without fields on scope all", (action) => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: [action], scope: "all" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "invalid" }],
    }),
  );
});

it("refuses an object the catalog does not offer", () => {
  expect(() =>
    parseCustomGrants([{ object: "nope", actions: ["read"], scope: "all" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.object", code: "invalid" }],
    }),
  );
});

it("refuses an action the object does not support", () => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: ["delete"], scope: "all" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.actions", code: "not_allowed" }],
    }),
  );
});

it("refuses an empty actions list", () => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: [], scope: "all" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.actions", code: "invalid" }],
    }),
  );
});

it("refuses an unknown action name", () => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: ["administer"], scope: "all" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.actions", code: "invalid" }],
    }),
  );
});

it("refuses an unknown scope", () => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: ["read"], scope: "everyone" }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.scope", code: "invalid" }],
    }),
  );
});

it.each(["self", "direct_reports", "all_reports", "managers"])(
  "refuses create among the actions on scope %s",
  (scope) => {
    expect(() =>
      parseCustomGrants(
        [{ object: "employee", actions: ["read", "create"], scope, fields: "*" }],
        catalog,
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "grants.0.scope", code: "not_allowed" }],
      }),
    );
  },
);

it("accepts a named list among the object's editable fields", () => {
  const grant = {
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["jobTitle", "locationId"],
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it("accepts an empty field list for a row that edits only sensitive fields", () => {
  const grant = {
    object: "employee",
    actions: ["read", "update"],
    scope: "all_reports",
    fields: [],
    sensitiveFields: [NI],
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it("accepts managerId on all reports", () => {
  const grant = {
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["managerId"],
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it.each([
  { name: "an unknown field", fields: ["nope"] },
  { name: "a sensitive field", fields: [NI] },
  { name: "a field twice", fields: ["jobTitle", "jobTitle"] },
])("refuses $name in fields", ({ fields }) => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: ["update"], scope: "all", fields }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "invalid" }],
    }),
  );
});

it.each([
  { field: "managerId", scope: "self" },
  { field: "email", scope: "self" },
  { field: "managerId", scope: "managers" },
  { field: "email", scope: "managers" },
])("refuses $field in a named list on $scope", ({ field, scope }) => {
  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["update"], scope, fields: ["jobTitle", field] }],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "not_allowed" }],
    }),
  );
});

it("refuses a named list on a grant that creates", () => {
  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["create"], scope: "all", fields: ["jobTitle"] }],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "not_allowed" }],
    }),
  );
});

it("accepts a sensitive field the object has on a grant that reads", () => {
  const grant = {
    object: "employee",
    actions: ["read"],
    scope: "all_reports",
    sensitiveFields: [NI],
  };

  expect(parseCustomGrants([grant], catalog)).toEqual([grant]);
});

it.each([
  { name: "an unknown field", sensitiveFields: ["example.gone"] },
  { name: "an ordinary field", sensitiveFields: ["jobTitle"] },
  { name: "a sensitive field twice", sensitiveFields: [NI, NI] },
])("refuses $name in sensitiveFields", ({ sensitiveFields }) => {
  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["read"], scope: "all", sensitiveFields }],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.sensitiveFields", code: "invalid" }],
    }),
  );
});

it("refuses sensitive fields on a grant that updates them without reading them", () => {
  expect(() =>
    parseCustomGrants(
      [
        {
          object: "employee",
          actions: ["update"],
          scope: "all_reports",
          fields: ["jobTitle"],
          sensitiveFields: [NI],
        },
      ],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.sensitiveFields", code: "not_allowed" }],
    }),
  );
});

it("refuses sensitive fields on a grant that neither reads nor updates", () => {
  expect(() =>
    parseCustomGrants(
      [
        {
          object: "employee",
          actions: ["create"],
          scope: "all",
          fields: "*",
          sensitiveFields: [NI],
        },
      ],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.sensitiveFields", code: "not_allowed" }],
    }),
  );
});

it("reports one field error per problem across grants", () => {
  expect(() =>
    parseCustomGrants(
      [
        { object: "nope", actions: ["read"], scope: "all" },
        { object: "employee", actions: ["read"], scope: "everyone" },
      ],
      catalog,
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [
        { field: "grants.0.object", code: "invalid" },
        { field: "grants.1.scope", code: "invalid" },
      ],
    }),
  );
});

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
