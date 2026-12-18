import { expect, it } from "vitest";

import { grantInputsOf, ticksOfProfile } from "../PermissionSettings/profileDraft";
import { withSensitiveFieldChoice } from "../PermissionSettings/sensitiveFieldChoice";
import { sensitiveFieldProfiles } from "./sensitiveFieldProfiles";

it("offers a deactivated custom profile that names the field, flagged deactivated", () => {
  const profiles = [EMPLOYEE, ADMIN, FORMER_HR, FORMER_PAYROLL];

  const offered = sensitiveFieldProfiles(profiles, OBJECTS, "employee", SALARY_BAND);

  expect(offered.map(({ key, active }) => ({ key, active }))).toEqual([
    { key: "EMPLOYEE", active: true },
    { key: "ADMIN", active: true },
    { key: FORMER_HR.key, active: false },
  ]);
});

it("unticking a deactivated profile saves it without the field", () => {
  const ticks = ticksOfProfile(FORMER_HR, OBJECTS);
  const unticked = {
    ...ticks,
    employee: withSensitiveFieldChoice(ticks.employee!, SALARY_BAND, { view: false, edit: false }),
  };

  expect(grantInputsOf(OBJECTS, unticked, FORMER_HR)).toEqual([
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
});

const SALARY_BAND = "custom.salaryBand";

const OBJECTS = [
  {
    object: "employee",
    actions: ["read", "update"],
    fields: [
      { name: "jobTitle", label: null, sensitive: false },
      { name: SALARY_BAND, label: "Salary band", sensitive: true },
    ],
    property: null,
  },
];

const PROFILE = {
  description: null,
  peopleCount: 0,
  operations: [],
  updatedAt: "2026-12-07T00:00:00.000Z",
  coreGrants: [],
  codeGrants: [],
  codeOperations: [],
};

const EMPLOYEE = {
  ...PROFILE,
  key: "EMPLOYEE",
  id: "EMPLOYEE",
  label: "Employee",
  builtIn: true,
  active: true,
  grants: [],
};

const ADMIN = {
  ...PROFILE,
  key: "ADMIN",
  id: "ADMIN",
  label: "Admin",
  builtIn: true,
  active: true,
  grants: [],
};

const FORMER_HR = {
  ...PROFILE,
  key: "custom.00000000-0000-4000-8000-000000000001",
  id: "custom.00000000-0000-4000-8000-000000000001",
  label: "HR",
  builtIn: false,
  active: false,
  grants: [
    {
      key: "custom.00000000-0000-4000-8000-000000000011",
      object: "employee",
      actions: ["read"],
      scope: "all",
      fields: null,
      fieldsWildcard: false,
      sensitiveFields: [SALARY_BAND],
      onlyRecords: null,
      hasOnlyRecords: false,
    },
  ],
};

const FORMER_PAYROLL = {
  ...PROFILE,
  key: "custom.00000000-0000-4000-8000-000000000002",
  id: "custom.00000000-0000-4000-8000-000000000002",
  label: "Payroll",
  builtIn: false,
  active: false,
  grants: [
    {
      key: "custom.00000000-0000-4000-8000-000000000012",
      object: "employee",
      actions: ["read"],
      scope: "all",
      fields: null,
      fieldsWildcard: false,
      sensitiveFields: [],
      onlyRecords: null,
      hasOnlyRecords: false,
    },
  ],
};
