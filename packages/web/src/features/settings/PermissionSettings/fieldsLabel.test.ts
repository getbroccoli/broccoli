import { expect, it } from "vitest";

import { fieldsLabel } from "./fieldsLabel";

it("says All fields for a row without field limits", () => {
  expect(fieldsLabel(undefined, FIELDS)).toBe("All fields");
});

it("counts the named fields out of every ordinary field", () => {
  const row = {
    edit: ["firstName", "jobTitle", "locationId"],
    sensitiveView: [],
    sensitiveEdit: [],
  };

  expect(fieldsLabel(row, FIELDS)).toBe("3 of 8 fields");
});

it("adds the sensitive fields the row reaches", () => {
  const row = { edit: ["jobTitle", "locationId"], sensitiveView: [NI], sensitiveEdit: [NI] };

  expect(fieldsLabel(row, FIELDS)).toBe("2 of 8 fields + 1 sensitive");
});

it("adds the sensitive fields to All fields", () => {
  const row = { edit: "*" as const, sensitiveView: [NI, SALARY], sensitiveEdit: [] };

  expect(fieldsLabel(row, FIELDS)).toBe("All fields + 2 sensitive");
});

it("leaves out a field the catalog no longer lists", () => {
  const row = {
    edit: ["jobTitle", "example.retired"],
    sensitiveView: ["example.gone"],
    sensitiveEdit: [],
  };

  expect(fieldsLabel(row, FIELDS)).toBe("1 of 8 fields");
});

const NI = "example.nationalInsuranceNumber";

const SALARY = "example.salary";

const FIELDS = [
  ...[
    "firstName",
    "lastName",
    "email",
    "jobTitle",
    "locationId",
    "departmentId",
    "startDate",
    "managerId",
  ].map((name) => ({ name, label: null, sensitive: false })),
  { name: NI, label: "National Insurance number", sensitive: true },
  { name: SALARY, label: "Salary", sensitive: true },
];
