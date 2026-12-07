import { expect, it } from "vitest";

import { parseCustomGrants, type PermissionCatalog } from "./customGrants";

const catalog = {
  employee: { actions: ["create", "read", "update"] },
} as PermissionCatalog;

it("parses a known object, action and scope into a grant without a key", () => {
  expect(
    parseCustomGrants([{ object: "employee", actions: ["read"], scope: "all" }], catalog),
  ).toEqual([{ object: "employee", actions: ["read"], scope: "all" }]);
});

it("accepts delete without fields", () => {
  const grant = { object: "employee", actions: ["delete"], scope: "all" };

  expect(parseCustomGrants([grant], { employee: { actions: ["delete"] } })).toEqual([grant]);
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

it.each([
  { name: "a named", fields: ["firstName"] },
  { name: "an empty", fields: [] },
])("refuses $name field list", ({ fields }) => {
  expect(() =>
    parseCustomGrants([{ object: "employee", actions: ["update"], scope: "all", fields }], catalog),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "grants.0.fields", code: "not_allowed" }],
    }),
  );
});

it("refuses a grant naming sensitive fields", () => {
  expect(() =>
    parseCustomGrants(
      [{ object: "employee", actions: ["read"], scope: "all", sensitiveFields: ["salary"] }],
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
