import { expect, it } from "vitest";

import { assigneeProblem } from "./processTriggerChecks";

it("leaves a custom person field on a record type that takes custom fields to the load check", () => {
  expect(assigneeOn("acme.example.Asset", "custom.owner")).toBeNull();
});

it("refuses a custom person field on a record type that takes no custom fields", () => {
  expect(assigneeOn("acme.example.Item", "custom.owner")).toBe(
    "assigns to field custom.owner, which acme.example.Item does not list as an employee field",
  );
});

it("refuses a built-in field the record type does not list, though it takes custom fields", () => {
  expect(assigneeOn("acme.example.Asset", "owner")).toBe(
    "assigns to field owner, which acme.example.Asset does not list as an employee field",
  );
});

it("accepts a built-in field the record type lists", () => {
  expect(assigneeOn("acme.example.Item", "coordinator")).toBeNull();
});

function assigneeOn(recordType: string, field: string): string | null {
  return assigneeProblem(
    { kind: "record_employee", field },
    "manual",
    { recordType },
    {
      employeeFieldsOf: (type) => (type === "acme.example.Item" ? ["coordinator"] : []),
      takesCustomFields: (type) => type === "acme.example.Asset",
    },
  );
}
