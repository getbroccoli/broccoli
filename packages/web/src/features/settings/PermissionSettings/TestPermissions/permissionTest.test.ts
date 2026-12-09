import { expect, it } from "vitest";

import { type HeldProfile, testGrid } from "./permissionTest";

const EMPLOYEE_OBJECT = {
  object: "employee",
  actions: ["read", "create", "update", "delete", "act_as"],
  fields: [{ name: "first_name" }, { name: "job_title" }],
};

const TIME_OFF_OBJECT = { object: "time_off", actions: ["read", "create", "update"], fields: [] };

const EMPLOYEES = [EMPLOYEE_OBJECT];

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

it("keeps an object no profile ticks, as not reached and with no rows shown", () => {
  const [, timeOff] = testGrid([EMPLOYEE], [EMPLOYEE_OBJECT, TIME_OFF_OBJECT]).objects;

  expect(timeOff).toMatchObject({ object: "time_off", reached: false, shown: [] });
});

it("covers an empty Direct reports Edit under a field-limited All reports Edit", () => {
  const employee: HeldProfile = {
    label: "Employee",
    active: true,
    grants: [
      { object: "employee", actions: ["update"], scope: "all_reports", fields: ["first_name"] },
    ],
    operations: [],
  };

  const [profiles] = testGrid([employee], EMPLOYEES).objects;

  expect(profiles?.rows.direct_reports?.cells.update).toEqual({
    granted: false,
    covered: true,
    via: ["Employee"],
  });
});

it("keeps a ticked Direct reports Edit uncovered when the wider Edit reaches fewer fields", () => {
  const editor: HeldProfile = {
    label: "Editor",
    active: true,
    grants: [
      { object: "employee", actions: ["update"], scope: "all_reports", fields: ["first_name"] },
      {
        object: "employee",
        actions: ["update"],
        scope: "direct_reports",
        fields: ["first_name", "job_title"],
      },
    ],
    operations: [],
  };

  const [profiles] = testGrid([editor], EMPLOYEES).objects;

  expect(profiles?.rows.direct_reports?.cells.update).toEqual({
    granted: true,
    covered: false,
    via: ["Editor"],
  });
});

it("shows only rows with a tick or a grey tick", () => {
  const employee: HeldProfile = {
    label: "Employee",
    active: true,
    grants: [
      { object: "employee", actions: ["read"], scope: "self" },
      { object: "employee", actions: ["update"], scope: "all_reports", fields: "*" },
    ],
    operations: [],
  };

  const [profiles] = testGrid([employee], EMPLOYEES).objects;

  expect(profiles?.shown).toEqual(["self", "direct_reports", "all_reports"]);
});

it("shows only Everyone and rows it doesn't cover when Everyone ticks every action", () => {
  const owner: HeldProfile = {
    label: "Owner",
    active: true,
    grants: [
      {
        object: "employee",
        actions: ["read", "create", "update", "delete", "act_as"],
        scope: "all",
        fields: ["first_name"],
      },
    ],
    operations: [],
  };
  const [profiles] = testGrid([owner, HR], EMPLOYEES).objects;

  expect(profiles?.shown).toEqual(["direct_reports", "all"]);
});

it("lists an Edit line with the profiles whose own grant ticks that row", () => {
  const employee: HeldProfile = {
    label: "Employee",
    active: true,
    grants: [
      { object: "employee", actions: ["update"], scope: "self", fields: ["first_name"] },
      { object: "employee", actions: ["update"], scope: "all_reports", fields: ["first_name"] },
    ],
    operations: [],
  };

  const [profiles] = testGrid([employee, HR], EMPLOYEES).objects;

  expect(profiles?.rows.self?.limits).toEqual([{ kind: "edit", via: ["Employee"] }]);
  expect(profiles?.rows.direct_reports?.limits).toEqual([{ kind: "edit", via: ["HR"] }]);
});

it("lists no field line on an object without fields", () => {
  const manager: HeldProfile = {
    label: "Manager",
    active: true,
    grants: [
      { object: "time_off", actions: ["read", "update"], scope: "all_reports", fields: "*" },
    ],
    operations: [],
  };

  const [timeOff] = testGrid([manager], [TIME_OFF_OBJECT]).objects;

  expect(timeOff?.rows.all_reports?.limits).toEqual([]);
});

it("lists a request line for Self Add when Everyone may not Add", () => {
  const employee: HeldProfile = {
    label: "Employee",
    active: true,
    grants: [{ object: "time_off", actions: ["create"], scope: "self", fields: "*" }],
    operations: [],
  };

  const [timeOff] = testGrid([employee], [TIME_OFF_OBJECT]).objects;

  expect(timeOff?.rows.self?.limits).toEqual([{ kind: "request", via: ["Employee"] }]);
});

it("lists no request line when Everyone may Add", () => {
  const admin: HeldProfile = {
    label: "Admin",
    active: true,
    grants: [
      { object: "time_off", actions: ["create"], scope: "self", fields: "*" },
      { object: "time_off", actions: ["create"], scope: "all", fields: "*" },
    ],
    operations: [],
  };

  const [timeOff] = testGrid([admin], [TIME_OFF_OBJECT]).objects;

  expect(timeOff?.rows.self?.limits).toEqual([]);
});

it("lists a sensitive View line only when no Edit line on the row names the field", () => {
  const manager: HeldProfile = {
    label: "Manager",
    active: true,
    grants: [
      {
        object: "employee",
        actions: ["read", "update"],
        scope: "self",
        fields: ["first_name"],
        sensitiveFields: ["salary"],
      },
      {
        object: "employee",
        actions: ["read"],
        scope: "direct_reports",
        sensitiveFields: ["salary"],
      },
    ],
    operations: [],
  };

  const [profiles] = testGrid([manager], EMPLOYEES).objects;

  expect(profiles?.rows.self?.limits).toEqual([{ kind: "edit", via: ["Manager"] }]);
  expect(profiles?.rows.direct_reports?.limits).toEqual([
    { kind: "sensitiveView", via: ["Manager"] },
  ]);
});
