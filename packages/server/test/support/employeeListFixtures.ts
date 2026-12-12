import { ADMIN, employeeServices, signedIn } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";

import { EXAMPLE_FIELDS } from "./exampleFieldsModule";
import { loadedExampleFields } from "./loadedExampleFields";

export const fieldValues = [
  { fieldId: "example.quota", match: 0, other: 12 },
  { fieldId: "example.remote", match: false, other: true },
  { fieldId: "example.renewalDate", match: "2028-02-29", other: "2028-03-01" },
  { fieldId: "example.territory", match: "north", other: "south" },
  { fieldId: "example.badgeName", match: "Kit", other: "Sam" },
  { fieldId: "example.accountOwner", match: null, other: null },
] as const;

export const southFirst = EXAMPLE_FIELDS.map((field) =>
  field.options
    ? {
        ...field,
        options: field.options.map((option) => ({ ...option, position: 100 - option.position })),
      }
    : field,
);

export const restrictedFields = [
  ...EXAMPLE_FIELDS,
  { ...EXAMPLE_FIELDS[1]!, id: "example.sensitive", sensitive: true },
  { ...EXAMPLE_FIELDS[1]!, id: "example.inactive", active: false },
];

export async function employeesWithFields(orm: Orm, fields = EXAMPLE_FIELDS) {
  return employeeServices(orm, { customFields: await loadedExampleFields(orm, fields) });
}

export async function setValue(
  employees: ReturnType<typeof employeeServices>,
  id: string,
  fieldId: string,
  valueJson: unknown,
) {
  await employees.updateEmployee(ADMIN, { id, fields: [{ fieldId, valueJson }] });
}

export const activeOptions = EXAMPLE_FIELDS.map((field) =>
  field.options
    ? { ...field, options: field.options.map((option) => ({ ...option, active: true })) }
    : field,
);

export function reportsReader(orm: Orm, employeeId: string) {
  return signedIn(orm, {
    employeeId,
    grants: [
      { key: "employee.read.reports", object: "employee", actions: ["read"], scope: "all_reports" },
    ],
  });
}

export const invalidValues = [
  {
    reason: "a number sent as text",
    fieldId: "example.quota",
    equalsJson: "twelve",
  },
  {
    reason: "an impossible date",
    fieldId: "example.renewalDate",
    equalsJson: "2028-02-30",
  },
  {
    reason: "an unknown option",
    fieldId: "example.territory",
    equalsJson: "east",
  },
  {
    reason: "a non-UUID person ID",
    fieldId: "example.accountOwner",
    equalsJson: "x",
  },
  { reason: "a NUL character", fieldId: "example.badgeName", equalsJson: "a\u0000b" },
  {
    reason: "an unpaired UTF-16 surrogate",
    fieldId: "example.badgeName",
    equalsJson: "a\uD800b",
  },
  {
    reason: "text longer than 1000 characters",
    fieldId: "example.badgeName",
    equalsJson: "a".repeat(1001),
  },
  {
    reason: "a boolean sent as text",
    fieldId: "example.remote",
    equalsJson: "yes",
  },
];

export const sortValues = [
  { fieldId: "example.quota", low: 2, high: 12 },
  { fieldId: "example.renewalDate", low: "2028-02-29", high: "2029-01-01" },
  { fieldId: "example.territory", low: "south", high: "north" },
  { fieldId: "example.badgeName", low: "ada", high: "Zoe" },
  { fieldId: "example.remote", low: false, high: true },
];

export function ids(page: { edges: { node: { id: string } }[] }) {
  return page.edges.map(({ node }) => node.id);
}

export function invalidInput(field: string, code: string) {
  const fieldErrors = [{ field, code }];
  return { code: "INVALID_INPUT", message: "The input is invalid.", fieldErrors };
}
