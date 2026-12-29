import { expect, it } from "vitest";

import { coreGrantLabel, coreGrantsCoverage, moduleNameOfProfile } from "./coreGrants";

it.each([
  { key: "acme.example.FINANCE", module: "Example" },
  { key: "acme.expenses.FINANCE", module: "Expenses" },
  { key: "timeOff.MANAGER", module: "Time off" },
])("names the module of $key as $module", ({ key, module }) => {
  expect(moduleNameOfProfile(key)).toBe(module);
});

it("labels a bank account core grant with its action, scope, object and module", () => {
  const grant = { object: "bank_account", actions: ["read"], scope: "all" };

  expect(coreGrantLabel(grant, "acme.example.FINANCE")).toBe(
    "View · Everyone · Bank details · from Example",
  );
});

it("names the sensitive fields a core grant on people reads", () => {
  const grant = {
    object: "employee",
    actions: ["read"],
    scope: "all",
    sensitiveFields: ["acme.example.payrollNumber"],
  };

  expect(coreGrantLabel(grant, "acme.example.FINANCE")).toBe(
    "View · Everyone · People, Payroll number · from Example",
  );
});

it("labels several actions of a bank account core grant", () => {
  const grant = { object: "bank_account", actions: ["read", "update"], scope: "all" };

  expect(coreGrantLabel(grant, "acme.expenses.FINANCE")).toBe(
    "View, Edit · Everyone · Bank details · from Expenses",
  );
});

it("keeps an unknown action and scope raw in a core grant label", () => {
  const grant = { object: "bank_account", actions: ["administer"], scope: "workflow" };

  expect(coreGrantLabel(grant, "acme.example.FINANCE")).toBe(
    "administer · workflow · Bank details · from Example",
  );
});

it("covers nothing when a module profile has no core grants", () => {
  expect(coreGrantsCoverage([], "acme.example.FINANCE")).toBeNull();
});

it("covers the bank details a module profile reads", () => {
  expect(coreGrantsCoverage([{ object: "bank_account" }], "acme.example.FINANCE")).toBe(
    "Bank details · from Example",
  );
});

it("lists distinct objects a module profile's core grants cover", () => {
  const grants = [{ object: "bank_account" }, { object: "document" }];

  expect(coreGrantsCoverage(grants, "acme.example.FINANCE")).toBe(
    "Bank details, Documents · from Example",
  );
});
