import { expect, it } from "vitest";

import { type HeldProfile, testGrid } from "./permissionTest";

const EMPLOYEES = [{ object: "employee" }];

const EMPLOYEE: HeldProfile = {
  label: "Employee",
  active: true,
  grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  operations: [],
};

const HR: HeldProfile = {
  label: "HR",
  active: true,
  grants: [
    { object: "employee", actions: ["read"], scope: "all" },
    { object: "employee", actions: ["update"], scope: "direct_reports", fields: "*" },
    { object: "employee", actions: ["delete"], scope: "direct_reports" },
  ],
  operations: [],
};

it("gives Employee and HR Everyone View via both and Direct reports Delete via HR", () => {
  const [profiles] = testGrid([EMPLOYEE, HR], EMPLOYEES).objects;

  expect(profiles?.rows.all?.cells.read).toEqual({
    granted: true,
    covered: false,
    via: ["Employee", "HR"],
  });
  expect(profiles?.rows.direct_reports?.cells.delete).toEqual({
    granted: true,
    covered: false,
    via: ["HR"],
  });
});

it("covers a Direct reports tick when All reports has it", () => {
  const editor: HeldProfile = {
    label: "Editor",
    active: true,
    grants: [{ object: "employee", actions: ["update"], scope: "all_reports", fields: "*" }],
    operations: [],
  };

  const [profiles] = testGrid([editor], EMPLOYEES).objects;

  expect(profiles?.rows.direct_reports?.cells.update).toEqual({
    granted: false,
    covered: true,
    via: ["Editor"],
  });
});

it("adds nothing for an inactive profile", () => {
  const inactiveAdmin: HeldProfile = {
    label: "Admin",
    active: false,
    grants: [{ object: "employee", actions: ["delete"], scope: "all" }],
    operations: ["MANAGE_PERMISSIONS"],
  };

  const grid = testGrid([EMPLOYEE, inactiveAdmin], EMPLOYEES);

  expect(grid).toEqual(testGrid([EMPLOYEE], EMPLOYEES));
});

it("gives nothing for a deactivated built-in Admin whose data still lists its grants", () => {
  const inactiveAdmin: HeldProfile = {
    label: "Admin",
    active: false,
    grants: [
      {
        object: "employee",
        actions: ["create", "read", "update", "delete", "act_as"],
        scope: "all",
        fields: "*",
      },
      { object: "working_pattern", actions: ["read"], scope: "all" },
      { object: "time_off", actions: ["read"], scope: "all" },
    ],
    operations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS", "MANAGE_MODULE_OPTIONS"],
  };

  const grid = testGrid([EMPLOYEE, inactiveAdmin], EMPLOYEES);

  expect(grid).toEqual(testGrid([EMPLOYEE], EMPLOYEES));
});

it("never lists a sensitive field for an Edit on every field", () => {
  const editor: HeldProfile = {
    label: "Editor",
    active: true,
    grants: [{ object: "employee", actions: ["update"], scope: "all", fields: "*" }],
    operations: [],
  };

  const [profiles] = testGrid([editor], EMPLOYEES).objects;

  expect(profiles?.rows.all?.fields).toEqual({ edit: "*", sensitiveView: [], sensitiveEdit: [] });
});

it("lists the fields of a field-limited Edit", () => {
  const editor: HeldProfile = {
    label: "Editor",
    active: true,
    grants: [
      {
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["jobTitle", "department"],
      },
    ],
    operations: [],
  };

  const [profiles] = testGrid([editor], EMPLOYEES).objects;

  expect(profiles?.rows.direct_reports?.fields.edit).toEqual(["jobTitle", "department"]);
});

it("lists each operation once with the profiles that give it", () => {
  const owner: HeldProfile = { ...EMPLOYEE, label: "Owner", operations: ["MANAGE_PERMISSIONS"] };
  const admin: HeldProfile = {
    ...EMPLOYEE,
    label: "Admin",
    operations: ["MANAGE_PERMISSIONS", "MANAGE_MODULES"],
  };

  const { operations } = testGrid([owner, admin], EMPLOYEES);

  expect(operations).toEqual([
    { key: "MANAGE_PERMISSIONS", via: ["Owner", "Admin"] },
    { key: "MANAGE_MODULES", via: ["Admin"] },
  ]);
});

it("lists a catalog operation nobody gives, with no profile", () => {
  const { operations } = testGrid([EMPLOYEE], EMPLOYEES, [
    "MANAGE_WORKSPACE",
    "MANAGE_PERMISSIONS",
  ]);

  expect(operations).toEqual([
    { key: "MANAGE_WORKSPACE", via: [] },
    { key: "MANAGE_PERMISSIONS", via: [] },
  ]);
});

it("follows the catalog's order and keeps an operation the catalog no longer offers", () => {
  const owner: HeldProfile = {
    ...EMPLOYEE,
    label: "Owner",
    operations: ["DEVELOP_MODULES", "MANAGE_PERMISSIONS"],
  };

  const { operations } = testGrid([owner], EMPLOYEES, ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"]);

  expect(operations).toEqual([
    { key: "MANAGE_WORKSPACE", via: [] },
    { key: "MANAGE_PERMISSIONS", via: ["Owner"] },
    { key: "DEVELOP_MODULES", via: ["Owner"] },
  ]);
});

it("gives no operation for an inactive profile", () => {
  const deactivated: HeldProfile = {
    ...EMPLOYEE,
    label: "Admin",
    active: false,
    operations: ["MANAGE_PERMISSIONS"],
  };

  const { operations } = testGrid([deactivated], EMPLOYEES, ["MANAGE_PERMISSIONS"]);

  expect(operations).toEqual([{ key: "MANAGE_PERMISSIONS", via: [] }]);
});

it("keeps an object no profile ticks, as not reached", () => {
  const { objects } = testGrid([EMPLOYEE], [{ object: "employee" }, { object: "time_off" }]);

  expect(objects.map(({ object, reached }) => ({ object, reached }))).toEqual([
    { object: "employee", reached: true },
    { object: "time_off", reached: false },
  ]);
});
