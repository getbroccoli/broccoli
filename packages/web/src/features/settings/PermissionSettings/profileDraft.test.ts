import { expect, it } from "vitest";

import {
  changedCount,
  codeTicksOfProfile,
  grantInputsOf,
  ticksOfProfile,
  toggleTick,
} from "./profileDraft";
import { isRowEdited, resetRow, toggleEditField, toggleSensitiveField } from "./profileGrid";

it("omits grants from a draft that changes only the label", () => {
  const profile = {
    ...COPY,
    label: "HR",
    grants: [
      {
        key: "custom.00000000-0000-4000-8000-000000000001",
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["jobTitle"],
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: null,
        hasOnlyRecords: false,
      },
    ],
  };
  const objects = [{ object: "employee", actions: ["update"], fields: [], property: null }];
  const ticks = ticksOfProfile(profile, objects);

  const draft = { label: "People ops", grants: grantInputsOf(objects, ticks, profile) };

  expect(draft.grants).toBeUndefined();
});

it("keeps a saved grant the catalog cannot show beside the grid's grants when another object's grid changes", () => {
  const object = "acme.example.item";
  const profile = {
    ...COPY,
    grants: [
      {
        key: "item",
        object,
        actions: ["read", "act_as"],
        scope: "all",
        fields: null,
        fieldsWildcard: false,
        sensitiveFields: [],
        onlyRecords: null,
        hasOnlyRecords: false,
      },
    ],
  };
  const objects = [
    { object, actions: ["read"], fields: [], property: null },
    { object: "employee", actions: ["read"], fields: [], property: null },
  ];
  const ticks = ticksOfProfile(profile, objects);
  expect(ticks[object]).toEqual({});
  ticks.employee = toggleTick(ticks.employee!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
    { object, actions: ["read", "act_as"], scope: "all" },
  ]);
});

it("keeps a restricted document grant when another object's grid changes", () => {
  const profile = {
    ...COPY,
    grants: [
      {
        key: "document",
        object: "document",
        actions: ["read"],
        scope: "all_reports",
        fields: null,
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: { category: ["certificates"] },
        hasOnlyRecords: true,
      },
    ],
  };
  const objects = [
    { object: "document", actions: ["read"], fields: [], property: null },
    { object: "employee", actions: ["read"], fields: [], property: null },
  ];
  const ticks = ticksOfProfile(profile, objects);
  expect(ticks.document).toEqual({});
  ticks.employee = toggleTick(ticks.employee!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
    {
      object: "document",
      actions: ["read"],
      scope: "all_reports",
      onlyRecords: { category: ["certificates"] },
    },
  ]);
});

it("keeps stored field limits when another object's grid changes", () => {
  const objects = [EMPLOYEE_OBJECT, WORKING_PATTERN_OBJECT];
  const ticks = ticksOfProfile(HR, objects);
  ticks.working_pattern = toggleTick(ticks.working_pattern!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, HR)).toEqual([
    { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [NI] },
    {
      object: "employee",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["jobTitle", "locationId"],
      sensitiveFields: [NI],
    },
    { object: "working_pattern", actions: ["read"], scope: "all" },
  ]);
});

it("counts a change of fields alone as a change", () => {
  const objects = [EMPLOYEE_OBJECT];
  const ticks = ticksOfProfile(HR, objects);
  ticks.employee = {
    ...ticks.employee,
    fields: { all_reports: { edit: ["jobTitle"], sensitiveView: [NI], sensitiveEdit: [NI] } },
  };

  expect(changedCount({ profile: HR, objects, label: "HR", description: "", ticks })).toBe(1);
  expect(grantInputsOf(objects, ticks, HR)).toContainEqual({
    object: "employee",
    actions: ["read", "update"],
    scope: "all_reports",
    fields: ["jobTitle"],
    sensitiveFields: [NI],
  });
});

it("saves all ordinary fields when Edit is ticked after a sensitive View", () => {
  const objects = [EMPLOYEE_OBJECT];
  const profile = { ...HR, grants: [{ ...HR.grants[0]!, sensitiveFields: [] }] };
  const ticks = ticksOfProfile(profile, objects);

  ticks.employee = toggleSensitiveField(ticks.employee!, "all_reports", "sensitiveView", NI, true);
  ticks.employee = toggleTick(ticks.employee, "all_reports", "update", true);

  expect(grantInputsOf(objects, ticks, profile)).toContainEqual({
    object: "employee",
    scope: "all_reports",
    actions: ["update"],
    fields: ["*"],
  });
});

it("keeps the draft unchanged after reticking a named ordinary field", () => {
  const objects = [EMPLOYEE_OBJECT];
  const ordinary = EMPLOYEE_OBJECT.fields
    .filter((field) => !field.sensitive)
    .map((field) => field.name);
  const ticks = ticksOfProfile(HR, objects);

  ticks.employee = toggleEditField(ticks.employee!, "all_reports", "jobTitle", false, ordinary);
  ticks.employee = toggleEditField(ticks.employee, "all_reports", "jobTitle", true, ordinary);

  expect(grantInputsOf(objects, ticks, HR)).toBeUndefined();
  expect(changedCount({ profile: HR, objects, label: HR.label, description: "", ticks })).toBe(0);
});

it("keeps the draft unchanged after reticking a named sensitive field", () => {
  const salary = "example.salary";
  const objects = [
    {
      ...EMPLOYEE_OBJECT,
      fields: [...EMPLOYEE_OBJECT.fields, { name: salary, label: "Salary", sensitive: true }],
    },
  ];
  const profile = { ...HR, grants: [{ ...HR.grants[0]!, sensitiveFields: [NI, salary] }] };
  const ticks = ticksOfProfile(profile, objects);

  ticks.employee = toggleSensitiveField(ticks.employee!, "all_reports", "sensitiveView", NI, false);
  ticks.employee = toggleSensitiveField(ticks.employee, "all_reports", "sensitiveView", NI, true);

  expect(grantInputsOf(objects, ticks, profile)).toBeUndefined();
  expect(changedCount({ profile, objects, label: profile.label, description: "", ticks })).toBe(0);
});

it("resets a built-in row to code and counts the reset as a change", () => {
  const builtIn = {
    ...COPY,
    key: "EMPLOYEE",
    id: "EMPLOYEE",
    label: "Employee",
    builtIn: true,
    grants: [
      {
        key: "employee.read.all",
        object: "employee",
        actions: ["read"],
        scope: "all",
        fields: null,
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: null,
        hasOnlyRecords: false,
      },
    ],
    codeGrants: [
      {
        key: "employee.read.all",
        object: "employee",
        actions: ["read"],
        scope: "all",
        fields: null,
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: null,
        hasOnlyRecords: false,
      },
      {
        key: "employee.update.reports",
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["firstName", "jobTitle"],
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: null,
        hasOnlyRecords: false,
      },
    ],
  };
  const objects = [EMPLOYEE_OBJECT];
  const ticks = ticksOfProfile(builtIn, objects);
  const codeTicks = codeTicksOfProfile(builtIn, objects);

  expect(isRowEdited(ticks.employee!, codeTicks.employee!, "all_reports")).toBe(true);
  expect(
    changedCount({ profile: builtIn, objects, label: builtIn.label, description: "", ticks }),
  ).toBe(0);

  const reset = {
    employee: resetRow(ticks.employee!, codeTicks.employee!, "all_reports"),
  };

  expect(isRowEdited(reset.employee, codeTicks.employee!, "all_reports")).toBe(false);
  expect(
    changedCount({
      profile: builtIn,
      objects,
      label: builtIn.label,
      description: "",
      ticks: reset,
    }),
  ).toBe(1);
  expect(grantInputsOf(objects, reset, builtIn)).toContainEqual({
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["firstName", "jobTitle"],
  });
});

const COPY = {
  key: "custom.00000000-0000-4000-8000-000000000000",
  id: "custom.00000000-0000-4000-8000-000000000000",
  label: "Admin copy",
  description: null,
  builtIn: false,
  active: true,
  peopleCount: 0,
  operations: [],
  updatedAt: "2026-12-07T00:00:00.000Z",
  coreGrants: [],
  codeGrants: [],
  codeOperations: [],
};

const NI = "example.nationalInsuranceNumber";

const EMPLOYEE_OBJECT = {
  object: "employee",
  actions: ["read", "update"],
  fields: [
    { name: "firstName", label: null, sensitive: false },
    { name: "jobTitle", label: null, sensitive: false },
    { name: "locationId", label: null, sensitive: false },
    { name: NI, label: "National Insurance number", sensitive: true },
  ],
  property: null,
};

const WORKING_PATTERN_OBJECT = {
  object: "working_pattern",
  actions: ["read"],
  fields: [],
  property: null,
};

const HR = {
  ...COPY,
  label: "HR",
  grants: [
    {
      key: "custom.hr-view",
      object: "employee",
      actions: ["read"],
      scope: "all_reports",
      fields: null,
      fieldsWildcard: false,
      sensitiveFields: [NI],
      onlyRecords: null,
      hasOnlyRecords: false,
    },
    {
      key: "custom.hr-edit",
      object: "employee",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["jobTitle", "locationId"],
      fieldsWildcard: false,
      sensitiveFields: [NI],
      onlyRecords: null,
      hasOnlyRecords: false,
    },
  ],
};
