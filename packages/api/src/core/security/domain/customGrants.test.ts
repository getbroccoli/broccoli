import { expect, it } from "vitest";

import { parseCustomGrants, type PermissionCatalog } from "./customGrants";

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
