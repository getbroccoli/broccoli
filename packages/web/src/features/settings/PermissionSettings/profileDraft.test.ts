import { expect, it } from "vitest";

import { changedCount, grantInputsOf, ticksOfProfile, toggleTick } from "./profileDraft";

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
