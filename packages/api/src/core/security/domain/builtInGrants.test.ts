import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { EMPLOYEE_GRID, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT } from "#test/support";

import { builtInChanges, effectiveGrants } from "./builtInGrants";
import type { PermissionCatalog } from "./customGrants";

const EMPLOYEE = PERMISSION_PROFILES.EMPLOYEE.grants;

const catalog: PermissionCatalog = {
  employee: {
    actions: ["create", "read", "update", "delete", "act_as"],
    fields: ["firstName", "lastName", "email", "jobTitle", "avatar"],
    sensitiveFields: [],
  },
  working_pattern: {
    actions: ["create", "read", "update", "delete"],
    fields: [],
    sensitiveFields: [],
  },
  time_off: { actions: ["create", "read", "update", "delete"], fields: [], sensitiveFields: [] },
};

it("unticking All reports Edit removes the code grant and stores no copy", () => {
  expect(builtInChanges(EMPLOYEE, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT, catalog)).toEqual({
    removed: ["employee.update.reports"],
    added: [],
  });
});

it("a narrowed Fields list stores a copy that replaces the code grant", () => {
  const narrowed = [
    ...EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT,
    {
      object: "employee",
      actions: ["update"] as const,
      scope: "all_reports" as const,
      fields: ["jobTitle"],
    },
  ];

  expect(builtInChanges(EMPLOYEE, narrowed, catalog)).toEqual({
    removed: ["employee.update.reports"],
    added: [
      {
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["jobTitle"],
        replaces: "employee.update.reports",
      },
    ],
  });
});

it("submitting code's own grid stores nothing", () => {
  expect(builtInChanges(EMPLOYEE, EMPLOYEE_GRID, catalog)).toEqual({ removed: [], added: [] });
});

it("one code grant the grid splits into several grants stores nothing", () => {
  const code = [
    {
      key: "employee.manage.all",
      object: "employee",
      actions: ["create", "read", "update", "delete", "act_as"],
      scope: "all",
      fields: "*",
    },
  ] as const;
  const grid = [
    { object: "employee", actions: ["read", "delete", "act_as"], scope: "all" },
    { object: "employee", actions: ["update"], scope: "all", fields: "*" },
    { object: "employee", actions: ["create"], scope: "all", fields: "*" },
  ] as const;

  expect(builtInChanges(code, grid, catalog)).toEqual({ removed: [], added: [] });
});

it("a changed row removes all its code grants and the copy replaces the first key", () => {
  const code = [
    {
      key: "employee.update.titles",
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: ["jobTitle"],
    },
    {
      key: "employee.update.names",
      object: "employee",
      actions: ["update"],
      scope: "all_reports",
      fields: ["firstName", "lastName"],
    },
  ] as const;
  const grid = [
    { object: "employee", actions: ["update"], scope: "all_reports", fields: ["firstName"] },
  ] as const;

  expect(builtInChanges(code, grid, catalog)).toEqual({
    removed: ["employee.update.names", "employee.update.titles"],
    added: [
      {
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["firstName"],
        replaces: "employee.update.names",
      },
    ],
  });
});

it("a code grant the grid does not offer stays when its row changes", () => {
  const withoutOwnTimeOffDelete = EMPLOYEE_GRID.map((grant) =>
    grant.object === "time_off" && grant.scope === "self"
      ? { ...grant, actions: ["read" as const] }
      : grant,
  );

  expect(builtInChanges(EMPLOYEE, withoutOwnTimeOffDelete, catalog)).toEqual({
    removed: ["time_off.delete.self", "time_off.read.self"],
    added: [
      { object: "time_off", actions: ["read"], scope: "self", replaces: "time_off.delete.self" },
    ],
  });
});

it("an action the grid does not offer stays as a copy when its code grant is removed", () => {
  const code = [
    {
      key: "time_off.manage.self",
      object: "time_off",
      actions: ["create", "read", "delete"],
      scope: "self",
    },
  ] as const;
  const grid = [{ object: "time_off", actions: ["read"], scope: "self" }] as const;

  expect(builtInChanges(code, grid, catalog)).toEqual({
    removed: ["time_off.manage.self"],
    added: [
      { object: "time_off", actions: ["read"], scope: "self", replaces: "time_off.manage.self" },
      { object: "time_off", actions: ["create"], scope: "self", replaces: "time_off.manage.self" },
    ],
  });
});

it("a row without code grants stores a plain addition", () => {
  const grid = [
    ...EMPLOYEE_GRID,
    { object: "working_pattern", actions: ["read"] as const, scope: "managers" as const },
  ];

  expect(builtInChanges(EMPLOYEE, grid, catalog)).toEqual({
    removed: [],
    added: [{ object: "working_pattern", actions: ["read"], scope: "managers" }],
  });
});

it("a built-in Employee save keeps every document grant", () => {
  const saved = builtInChanges(EMPLOYEE, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT, catalog);

  const documentKeys = effectiveGrants(EMPLOYEE, { removed: saved.removed, added: [] })
    .filter(({ object }) => object === "document")
    .map(({ key }) => key);

  expect(documentKeys).toEqual(["document.read.self", "document.read.reports"]);
});

it("a built-in Employee save keeps its bank_account grant", () => {
  const saved = builtInChanges(EMPLOYEE, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT, catalog);

  const bankKeys = effectiveGrants(EMPLOYEE, { removed: saved.removed, added: [] })
    .filter(({ object }) => object === "bank_account")
    .map(({ key }) => key);

  expect(bankKeys).toEqual(["bank_account.manage.self"]);
});

it("effective grants are code's minus the removed keys, then the added ones", () => {
  const copy = {
    key: "custom.copy",
    object: "employee",
    actions: ["update"] as const,
    scope: "all_reports" as const,
    fields: ["jobTitle"],
    replaces: "employee.update.reports",
  };

  expect(
    effectiveGrants(EMPLOYEE, { removed: ["employee.update.reports"], added: [copy] }),
  ).toEqual([...EMPLOYEE.filter((grant) => grant.key !== "employee.update.reports"), copy]);
});

it("a removed key code no longer has is ignored, and a new code grant is effective", () => {
  const released = [
    ...EMPLOYEE,
    {
      key: "time_off.update.self",
      object: "time_off",
      actions: ["update"],
      scope: "self",
    } as const,
  ];

  expect(effectiveGrants(released, { removed: ["employee.retired.all"], added: [] })).toEqual(
    released,
  );
});
