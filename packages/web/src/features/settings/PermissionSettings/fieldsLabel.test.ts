import { expect, it } from "vitest";

import { fieldsLabel, selectableFields } from "./fieldsLabel";
import { grantsOf, rowFieldsOf, toggleEditField, type Ticks } from "./profileGrid";

it("says All fields for a row without field limits", () => {
  expect(fieldsLabel(undefined, FIELDS)).toBe("All fields");
});

it("counts the named fields out of every ordinary field", () => {
  const row = {
    edit: ["firstName", "jobTitle", "locationId"],
    sensitiveView: [],
    sensitiveEdit: [],
  };

  expect(fieldsLabel(row, FIELDS)).toBe("3 of 9 fields");
});

it("adds the sensitive fields the row reaches", () => {
  const row = { edit: ["jobTitle", "locationId"], sensitiveView: [NI], sensitiveEdit: [NI] };

  expect(fieldsLabel(row, FIELDS)).toBe("2 of 9 fields + 1 sensitive");
});

it("adds the sensitive fields to All fields", () => {
  const row = { edit: "*" as const, sensitiveView: [NI, SALARY], sensitiveEdit: [] };

  expect(fieldsLabel(row, FIELDS)).toBe("All fields + 2 sensitive");
});

it("says View only for a row with only View ticked", () => {
  expect(fieldsLabel(undefined, FIELDS, ["read"])).toBe("View only");
});

it("says All fields with the sensitive count for a row with View and a sensitive View", () => {
  const row = { edit: "*" as const, sensitiveView: [NI], sensitiveEdit: [] };

  expect(fieldsLabel(row, FIELDS, ["read"])).toBe("All fields + 1 sensitive");
});

it("leaves out a field the catalog no longer lists", () => {
  const row = {
    edit: ["jobTitle", "example.retired"],
    sensitiveView: ["example.gone"],
    sensitiveEdit: [],
  };

  expect(fieldsLabel(row, FIELDS)).toBe("1 of 9 fields");
});

it.each(["self", "managers"] as const)(
  "saves only selectable ordinary fields when narrowing All fields on %s",
  (scope) => {
    const ordinary = selectableFields(scope, FIELDS)
      .filter((field) => !field.sensitive)
      .map((field) => field.name);
    const ticks = toggleEditField({ [scope]: ["update"] }, scope, "jobTitle", false, ordinary);

    expect(grantsOf("employee", ticks)).toEqual([
      {
        object: "employee",
        scope,
        actions: ["update"],
        fields: ["firstName", "lastName", "locationId", "departmentId", "startDate", "endDate"],
      },
    ]);
  },
);

it.each(["self", "managers"] as const)(
  "restores All fields when the last selectable field is reticked on %s",
  (scope) => {
    const fields = FIELDS.filter((field) =>
      ["email", "managerId", "jobTitle", "locationId"].includes(field.name),
    );
    const ordinary = selectableFields(scope, fields).map((field) => field.name);
    const ticks: Ticks = {
      [scope]: ["update"],
      fields: { [scope]: { edit: ["locationId"], sensitiveEdit: [], sensitiveView: [] } },
    };
    const restored = toggleEditField(ticks, scope, "jobTitle", true, ordinary);

    expect(rowFieldsOf(restored, scope).edit).toBe("*");
  },
);

it.each(["self", "managers"] as const)(
  "counts only selectable ordinary fields in the Fields label on %s",
  (scope) => {
    const row = { edit: ["jobTitle"], sensitiveView: [NI], sensitiveEdit: [] };
    expect(fieldsLabel(row, selectableFields(scope, FIELDS))).toBe("1 of 7 fields + 1 sensitive");
  },
);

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
    "endDate",
    "managerId",
  ].map((name) => ({ name, label: null, sensitive: false })),
  { name: NI, label: "National Insurance number", sensitive: true },
  { name: SALARY, label: "Salary", sensitive: true },
];
