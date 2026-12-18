import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import { expect, it } from "vitest";

import { EMPLOYEE_GRID, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT } from "#test/support";

import { builtInChanges, effectiveGrants } from "./builtInGrants";

const EMPLOYEE = PERMISSION_PROFILES.EMPLOYEE.grants;

it("unticking All reports Edit removes the code grant and stores no copy", () => {
  expect(builtInChanges(EMPLOYEE, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT)).toEqual({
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

  expect(builtInChanges(EMPLOYEE, narrowed)).toEqual({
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

it("submitting the complete Employee grid stores nothing", () => {
  expect(builtInChanges(EMPLOYEE, EMPLOYEE_GRID)).toEqual({ removed: [], added: [] });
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

  expect(builtInChanges(code, grid)).toEqual({ removed: [], added: [] });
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

  expect(builtInChanges(code, grid)).toEqual({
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

it("a time_off self row submitted as read removes every code grant on the row and adds only the read copy", () => {
  const submitted = EMPLOYEE_GRID.filter(
    (grant) => grant.object !== "time_off" || grant.scope !== "self",
  );
  submitted.push({ object: "time_off", actions: ["read"], scope: "self" });

  expect(builtInChanges(EMPLOYEE, submitted)).toEqual({
    removed: ["time_off.create.self", "time_off.delete.self", "time_off.read.self"],
    added: [
      { object: "time_off", actions: ["read"], scope: "self", replaces: "time_off.create.self" },
    ],
  });
});

it("a hidden time_off create action omitted from the complete list is removed, not copied", () => {
  const submitted = EMPLOYEE_GRID.filter(
    (grant) =>
      !(grant.object === "time_off" && grant.scope === "self" && grant.actions.includes("create")),
  );

  expect(builtInChanges(EMPLOYEE, submitted)).toEqual({
    removed: ["time_off.create.self", "time_off.delete.self", "time_off.read.self"],
    added: [
      {
        object: "time_off",
        actions: ["read", "delete"],
        scope: "self",
        replaces: "time_off.create.self",
      },
    ],
  });
});

it("a row without code grants stores a plain addition", () => {
  const grid = [
    ...EMPLOYEE_GRID,
    { object: "working_pattern", actions: ["read"] as const, scope: "managers" as const },
  ];

  expect(builtInChanges(EMPLOYEE, grid)).toEqual({
    removed: [],
    added: [{ object: "working_pattern", actions: ["read"], scope: "managers" }],
  });
});

it("omitting both Document restricted grants removes their code keys with no copies", () => {
  const submitted = EMPLOYEE_GRID.filter((grant) => grant.object !== "document");

  expect(builtInChanges(EMPLOYEE, submitted)).toEqual({
    removed: ["document.read.self", "document.read.reports"],
    added: [],
  });
});

it("changing a Document restriction removes the old row's code key and adds the new copy without replaces", () => {
  const changed = EMPLOYEE_GRID.map((grant) =>
    grant.object === "document" && grant.scope === "all_reports"
      ? { ...grant, onlyRecords: { category: ["certificates"] } }
      : grant,
  );

  expect(builtInChanges(EMPLOYEE, changed)).toEqual({
    removed: ["document.read.reports"],
    added: [
      {
        object: "document",
        actions: ["read"],
        scope: "all_reports",
        onlyRecords: { category: ["certificates"] },
      },
    ],
  });
});

it("a submitted-only restricted row adds a copy with its onlyRecords and no replaces", () => {
  const submitted = [
    ...EMPLOYEE_GRID,
    {
      object: "document",
      actions: ["read"] as const,
      scope: "managers" as const,
      onlyRecords: { category: ["certificates"] },
    },
  ];

  expect(builtInChanges(EMPLOYEE, submitted)).toEqual({
    removed: [],
    added: [
      {
        object: "document",
        actions: ["read"],
        scope: "managers",
        onlyRecords: { category: ["certificates"] },
      },
    ],
  });
});

it("a built-in Employee save keeps every document grant", () => {
  const saved = builtInChanges(EMPLOYEE, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT);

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
