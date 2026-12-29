import { expect, it } from "vitest";

import { grantInputsOf, ticksOfProfile, toggleTick } from "./profileDraft";
import { toggleEditField } from "./profileGrid";

it("keeps the stored names of inactive fields the editor no longer lists", () => {
  const objects = [EMPLOYEE_OBJECT];
  const ticks = ticksOfProfile(HR, objects);
  ticks.employee = toggleEditField(ticks.employee!, "all_reports", "locationId", true, ORDINARY);

  expect(grantInputsOf(objects, ticks, HR)).toEqual([
    {
      object: "employee",
      actions: ["read"],
      scope: "all_reports",
      sensitiveFields: ["custom.salaryBand"],
    },
    {
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: ["jobTitle", "custom.tShirtSize", "locationId"],
    },
  ]);
});

it("keeps a restricted extra grant with an inactive field when another object's grid changes", () => {
  const profile = {
    ...HR,
    grants: [
      {
        key: "custom.document",
        object: "document",
        actions: ["read", "update"],
        scope: "all_reports",
        fields: ["custom.archiveReason"],
        fieldsWildcard: false,
        sensitiveFields: null,
        onlyRecords: { category: ["certificates"] },
        hasOnlyRecords: true,
      },
    ],
  };
  const objects = [
    { object: "document", actions: ["read", "update"], fields: [], property: null },
    { object: "employee", actions: ["read"], fields: [], property: null },
  ];
  const ticks = ticksOfProfile(profile, objects);
  expect(ticks.document).toEqual({});
  ticks.employee = toggleTick(ticks.employee!, "all", "read", true);

  expect(grantInputsOf(objects, ticks, profile)).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
    {
      object: "document",
      actions: ["read", "update"],
      scope: "all_reports",
      fields: ["custom.archiveReason"],
      onlyRecords: { category: ["certificates"] },
    },
  ]);
});

const ORDINARY = ["firstName", "jobTitle", "locationId"];

/** The editor's list: active fields only, so neither inactive field below is in it. */
const EMPLOYEE_OBJECT = {
  object: "employee",
  actions: ["read", "update"],
  fields: ORDINARY.map((name) => ({ name, label: null, sensitive: false })),
  property: null,
};

/** HR views the inactive sensitive Salary band and edits Job title and the inactive T-shirt size. */
const HR = {
  key: "custom.00000000-0000-4000-8000-000000000000",
  id: "custom.00000000-0000-4000-8000-000000000000",
  label: "HR",
  description: null,
  builtIn: false,
  active: true,
  peopleCount: 0,
  operations: [],
  updatedAt: "2026-12-10T00:00:00.000Z",
  coreGrants: [],
  codeGrants: [],
  codeOperations: [],
  grants: [
    {
      key: "custom.view",
      object: "employee",
      actions: ["read"],
      scope: "all_reports",
      fields: null,
      fieldsWildcard: false,
      sensitiveFields: ["custom.salaryBand"],
      onlyRecords: null,
      hasOnlyRecords: false,
    },
    {
      key: "custom.edit",
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: ["jobTitle", "custom.tShirtSize"],
      fieldsWildcard: false,
      sensitiveFields: null,
      onlyRecords: null,
      hasOnlyRecords: false,
    },
  ],
};
