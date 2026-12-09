/* eslint-disable max-lines -- the profile draft's tests, over the file limit the harness's tests already passed. */
import { expect, it } from "vitest";

import {
  changedCount,
  codeTicksOfProfile,
  grantInputsOf,
  operationEdited,
  operationInputsOf,
  resetOperation,
  ticksOfProfile,
  toggleOperation,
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
        sensitiveFields: ["example.salary"],
      },
    ],
  };
  const objects = [{ object: "employee", actions: ["update"], fields: [] }];
  const ticks = ticksOfProfile(profile, objects);

  const draft = { label: "People ops", grants: grantInputsOf(objects, ticks, profile) };

  expect(draft.grants).toBeUndefined();
});

it("omits a saved action the catalog hides when another object's grid changes", () => {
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
        sensitiveFields: [],
      },
    ],
  };
  const objects = [
    { object, actions: ["read"], fields: [] },
    { object: "employee", actions: ["read"], fields: [] },
  ];
  const ticks = ticksOfProfile(profile, objects);
  ticks.employee = toggleTick(ticks.employee!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object, actions: ["read"], scope: "all" },
    { object: "employee", actions: ["read"], scope: "all" },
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

it("leaves a stored field the catalog no longer lists out of the save", () => {
  const profile = {
    ...HR,
    grants: [
      {
        key: "custom.view",
        object: "employee",
        actions: ["read"],
        scope: "all_reports",
        fields: null,
        sensitiveFields: ["example.gone"],
      },
      {
        key: "custom.edit",
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["jobTitle", "example.retired"],
        sensitiveFields: null,
      },
    ],
  };
  const objects = [EMPLOYEE_OBJECT, WORKING_PATTERN_OBJECT];
  const ticks = ticksOfProfile(profile, objects);
  ticks.working_pattern = toggleTick(ticks.working_pattern!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object: "employee", actions: ["read"], scope: "all_reports" },
    { object: "employee", actions: ["update"], scope: "all_reports", fields: ["jobTitle"] },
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
        sensitiveFields: null,
      },
    ],
    codeGrants: [
      {
        key: "employee.read.all",
        object: "employee",
        actions: ["read"],
        scope: "all",
        fields: null,
        sensitiveFields: null,
      },
      {
        key: "employee.update.reports",
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["firstName", "jobTitle"],
        sensitiveFields: null,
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

it("ticking an operation adds it to the draft", () => {
  expect(toggleOperation(["MANAGE_WORKSPACE"], "timeOff.MANAGE_SETTINGS", true)).toEqual([
    "MANAGE_WORKSPACE",
    "timeOff.MANAGE_SETTINGS",
  ]);
});

it("unticking an operation removes it from the draft", () => {
  expect(
    toggleOperation(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], "MANAGE_WORKSPACE", false),
  ).toEqual(["timeOff.MANAGE_SETTINGS"]);
});

it("marks a built-in operation that differs from code as edited", () => {
  const profile = { builtIn: true, codeOperations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  expect(operationEdited(profile, ["MANAGE_WORKSPACE"], "MANAGE_PERMISSIONS")).toBe(true);
});

it("marks a built-in operation that matches code as not edited", () => {
  const profile = { builtIn: true, codeOperations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  expect(operationEdited(profile, ["MANAGE_WORKSPACE"], "MANAGE_WORKSPACE")).toBe(false);
});

it("never marks a custom profile's operation as edited", () => {
  const profile = { builtIn: false, codeOperations: [] };

  expect(operationEdited(profile, ["timeOff.MANAGE_SETTINGS"], "timeOff.MANAGE_SETTINGS")).toBe(
    false,
  );
});

it("resetting an operation puts back code's choice", () => {
  expect(
    resetOperation(["MANAGE_WORKSPACE"], "MANAGE_PERMISSIONS", [
      "MANAGE_WORKSPACE",
      "MANAGE_PERMISSIONS",
    ]),
  ).toEqual(["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"]);
});

it("omits operations from a draft that keeps the loaded ones", () => {
  const profile = { ...COPY, operations: ["timeOff.MANAGE_SETTINGS", "MANAGE_WORKSPACE"] };

  expect(
    operationInputsOf(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], profile),
  ).toBeUndefined();
});

it("sends every draft operation once one changes", () => {
  const profile = { ...COPY, operations: ["MANAGE_WORKSPACE"] };

  expect(operationInputsOf(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], profile)).toEqual([
    "MANAGE_WORKSPACE",
    "timeOff.MANAGE_SETTINGS",
  ]);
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
};

const WORKING_PATTERN_OBJECT = { object: "working_pattern", actions: ["read"], fields: [] };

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
      sensitiveFields: [NI],
    },
    {
      key: "custom.hr-edit",
      object: "employee",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["jobTitle", "locationId"],
      sensitiveFields: [NI],
    },
  ],
};
