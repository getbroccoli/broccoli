import { expect, it } from "vitest";

import {
  importedEmployeeErrors,
  parseAskedEmployeeIds,
  parseEmployeeUpdate,
  parseNewEmployee,
  parseImportedEmployee,
} from "./employee";

const input = { firstName: "Employee", lastName: "One", email: "employee1@example.com" };

it("returns no field errors for a complete employee", () => {
  expect(importedEmployeeErrors(input)).toEqual([]);
});

it("reports an empty last name as required", () => {
  expect(importedEmployeeErrors({ ...input, lastName: "" })).toEqual([
    { field: "lastName", code: "required" },
  ]);
});

it("returns one error per failing field in field order", () => {
  expect(importedEmployeeErrors({ ...input, firstName: "", email: "avery@" })).toEqual([
    { field: "firstName", code: "required" },
    { field: "email", code: "invalid" },
  ]);
});

it("returns null when a new employee has no last name", () => {
  expect(parseImportedEmployee({ ...input, lastName: "" })).toBeNull();
});

it("returns the normalised employee when the input is complete", () => {
  const employee = parseImportedEmployee({
    firstName: "  Employee  ",
    lastName: "  One  ",
    email: "  Employee1@EXAMPLE.COM  ",
  });

  expect(employee).toEqual({ ...input, jobTitle: null, startDate: null });
});

it("trims names and lowercases the email", () => {
  const employee = parseNewEmployee({
    firstName: "  Employee  ",
    lastName: "  One  ",
    email: "  Employee1@EXAMPLE.COM  ",
  });

  expect(employee).toEqual({ ...input, jobTitle: null, startDate: null });
});

it.each([undefined, null, "  "])("takes a new employee without an email (%j)", (email) => {
  expect(parseNewEmployee({ firstName: "Sam", lastName: "Patel", email })).toMatchObject({
    email: null,
  });
});

it("needs an email for an imported employee", () => {
  expect(importedEmployeeErrors({ ...input, email: null })).toEqual([
    { field: "email", code: "invalid" },
  ]);
});

it("turns a blank job title into null", () => {
  const employee = parseNewEmployee({ ...input, jobTitle: "   " });

  expect(employee.jobTitle).toBeNull();
});

it("rejects a blank first name", () => {
  expect(() => parseNewEmployee({ ...input, firstName: "   " })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      message: "The input is invalid.",
      fieldErrors: [{ field: "firstName", code: "required" }],
    }),
  );
});

it("rejects a malformed email", () => {
  expect(() => parseNewEmployee({ ...input, email: "not-an-email" })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      message: "The input is invalid.",
      fieldErrors: [{ field: "email", code: "invalid" }],
    }),
  );
});

it("rejects an email longer than 254 characters", () => {
  const email = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(58)}.com`;

  expect(() => parseNewEmployee({ ...input, email })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      message: "The input is invalid.",
      fieldErrors: [{ field: "email", code: "too_long" }],
    }),
  );
});

it("rejects an impossible start date", () => {
  expect(() => parseNewEmployee({ ...input, startDate: "2026-02-30" })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      message: "The input is invalid.",
      fieldErrors: [{ field: "startDate", code: "invalid" }],
    }),
  );
});

it("refuses more than 1000 asked employee ids, even when they repeat one id", () => {
  const ids = Array.from({ length: 1001 }, () => "00000000-0000-4000-8000-000000000001");

  expect(() => parseAskedEmployeeIds(ids)).toThrow(
    expect.objectContaining({ fieldErrors: [{ field: "ids", code: "too_many" }] }),
  );
});

it("parses an end date in an employee update", () => {
  expect(parseEmployeeUpdate({ endDate: "2027-06-30" }).changes).toEqual({ endDate: "2027-06-30" });
});

it("keeps an explicit null to clear the end date", () => {
  expect(parseEmployeeUpdate({ endDate: null }).changes).toEqual({ endDate: null });
});

it("rejects an impossible end date under the end date field", () => {
  expect(() => parseEmployeeUpdate({ endDate: "2027-06-31" })).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "endDate", code: "invalid" }],
    }),
  );
});
