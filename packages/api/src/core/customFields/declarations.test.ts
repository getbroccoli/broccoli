import { afterAll, expect, it } from "vitest";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";

import { connectDatabase, createLogger, customFieldsService } from "#test/support";

import { parseDeclarations } from "./domain";

const database = connectDatabase("postgres://localhost/example", createLogger("silent"));
afterAll(() => database.close());

const territory: CustomFieldDeclaration = {
  id: "example.territory",
  on: "Employee",
  type: "choice",
  label: "Territory",
  position: 10,
  options: [{ id: "north", label: "North", position: 10 }],
};

it("accepts fields declared on Employee by their module", () => {
  expect(() => declare([territory, { ...territory, id: "example.salesArea2" }])).not.toThrow();
});

it("orders choice options by position when the module declares them out of order", () => {
  const options = [
    { id: "north", label: "North", position: 20 },
    { id: "south", label: "South", position: 10 },
  ];

  const [field] = parseDeclarations(
    [{ id: "example", fields: [{ ...territory, options }] }],
    new Map([["Employee", "employee"]]),
  );

  expect(field?.options.map((option) => option.id)).toEqual(["south", "north"]);
});

it.each(["other.territory", "example.Territory", "example.sales-area", "example.region.zone"])(
  "refuses a field named %s",
  (id) => {
    expect(() => declare([{ ...territory, id }])).toThrow(
      new Error(
        `Module example: custom field ${id} must be named example.<name>, the name a lowercase letter then letters or digits.`,
      ),
    );
  },
);

it("refuses a repeated field id", () => {
  expect(() => declare([territory, territory])).toThrow(
    new Error("Module example: custom field example.territory is declared more than once."),
  );
});

it("reports every refused declaration", () => {
  const misnamed = { ...territory, id: "other.territory" };
  const untyped = { ...territory, id: "example.region", type: "money" };

  expect(() => declare([misnamed, untyped])).toThrow(
    new Error(
      "Module example: custom field other.territory must be named example.<name>, the name a lowercase letter then letters or digits.\n" +
        "Module example: custom field example.region has an invalid type.",
    ),
  );
});

it("names the later module when two modules declare the same field id", () => {
  expect(() =>
    customFieldsService(database.orm, [
      { id: "example", fields: [territory] },
      { id: "sales", fields: [territory] },
    ]),
  ).toThrow(new Error("Module sales: custom field example.territory is declared more than once."));
});

it.each([
  { path: "label", field: { ...territory, label: "Sales\u0000territory" } },
  {
    path: "options.0.label",
    field: { ...territory, options: [{ id: "north", label: "North\u0000region", position: 10 }] },
  },
])("refuses a null character in $path and identifies the field", ({ path, field }) => {
  expect(() => declare([field])).toThrow(
    new Error(`Module example: custom field example.territory has an invalid ${path}.`),
  );
});

it("refuses an unknown field type", () => {
  expect(() => declare([{ ...territory, type: "money" }])).toThrow(
    new Error("Module example: custom field example.territory has an invalid type."),
  );
});

it.each([
  ["a choice without options", { ...territory, options: [] }],
  ["options on a text field", { ...territory, type: "text" }],
  [
    "repeated option ids",
    { ...territory, options: [...territory.options!, ...territory.options!] },
  ],
])("refuses %s", (_, field) => {
  expect(() => declare([field])).toThrow(
    new Error("Module example: custom field example.territory has an invalid options."),
  );
});

it("places a field declared on a record type key on that record type", () => {
  const [field] = parseDeclarations(
    [{ id: "example", fields: [{ ...territory, on: "employee" }] }],
    new Map([["Employee", "employee"]]),
  );

  expect(field?.recordType).toBe("employee");
});

it("accepts a module that omits its custom fields", () => {
  expect(parseDeclarations([{ id: "example" }], new Map())).toEqual([]);
});

it("refuses a module whose fields are null", () => {
  expect(() => declare(null)).toThrow(
    new Error("Module example: fields must be a list of custom field declarations."),
  );
});

it("identifies a null declaration by its position", () => {
  expect(() => declare([territory, null])).toThrow(
    new Error("Module example: custom field #2 has an invalid declaration."),
  );
});

it("identifies a declaration without a string id by its position", () => {
  expect(() => declare([territory, { ...territory, id: 2 }])).toThrow(
    new Error("Module example: custom field #2 has an invalid id."),
  );
});

it("refuses a field on a record type that takes no custom fields", () => {
  expect(() => declare([{ ...territory, id: "example.termsCode", on: "Terms" }])).toThrow(
    new Error(
      "Module example: custom field example.termsCode is on Terms, which takes no custom fields.",
    ),
  );
});

function declare(fields: unknown) {
  // A module can supply malformed declarations at run time.
  return customFieldsService(database.orm, [
    { id: "example", fields: fields as CustomFieldDeclaration[] },
  ]);
}
