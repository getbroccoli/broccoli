import { expect, it } from "vitest";

import type { PermissionProfile } from "../cache";
import { profileCoverage } from "./profileCoverage";

it("names Employee's groups and counts the built-in grant switched off", () => {
  const employee = profileWith({
    key: "EMPLOYEE",
    builtIn: true,
    grants: [grant("employee", "self"), grant("time_off", "self")],
    codeGrants: [grant("employee", "self"), grant("time_off", "self"), grant("terms", "self")],
  });

  expect(profileCoverage(employee, OBJECTS, OPERATIONS)).toBe(
    "People, Time off · 1 built-in grant switched off",
  );
});

it("says Owner covers everything and resetting the workspace", () => {
  const owner = profileWith({ key: "OWNER", builtIn: true, grants: [grant("employee", "all")] });

  expect(profileCoverage(owner, OBJECTS, OPERATIONS)).toBe("Everything, and Reset workspace");
});

it("says Admin covers everything and workspace settings", () => {
  const admin = profileWith({ key: "ADMIN", builtIn: true, grants: [grant("employee", "all")] });

  expect(profileCoverage(admin, OBJECTS, OPERATIONS)).toBe("Everything, and workspace settings");
});

it("names a custom profile's groups, then its operations", () => {
  const custom = profileWith({
    grants: [grant("employee", "all")],
    operations: ["MANAGE_WORKSPACE"],
  });

  expect(profileCoverage(custom, OBJECTS, OPERATIONS)).toBe("People · Workspace settings");
});

it("says No permissions when a profile has neither a grant nor an operation", () => {
  expect(profileCoverage(profileWith({}), OBJECTS, OPERATIONS)).toBe("No permissions");
});

it("counts a document read grant as covering Documents", () => {
  const custom = profileWith({ grants: [grant("document", "all")] });

  expect(profileCoverage(custom, OBJECTS, OPERATIONS)).toBe("Documents");
});

it("counts a restricted document grant as covering Documents", () => {
  const restricted = {
    ...grant("document", "all_reports"),
    onlyRecords: { category: ["certificates"] },
    hasOnlyRecords: true,
  };
  const custom = profileWith({ grants: [restricted] });

  expect(profileCoverage(custom, OBJECTS, OPERATIONS)).toBe("Documents");
});

it("names a module profile's core grant as Bank details from its module", () => {
  const finance = profileWith({
    key: "acme.example.FINANCE",
    coreGrants: [grant("bank_account", "all")],
  });

  expect(profileCoverage(finance, OBJECTS, OPERATIONS)).toBe("Bank details · from Example");
});

it("names a module profile's groups before its core grant", () => {
  const finance = profileWith({
    key: "example.FINANCE",
    grants: [grant("employee", "all")],
    coreGrants: [grant("bank_account", "all")],
  });

  expect(profileCoverage(finance, OBJECTS, OPERATIONS)).toBe(
    "People · Bank details · from Example",
  );
});

type CoveredProfile = Pick<
  PermissionProfile,
  "key" | "builtIn" | "grants" | "coreGrants" | "codeGrants" | "operations"
>;

function profileWith(profile: Partial<CoveredProfile>): CoveredProfile {
  return {
    key: "custom.00000000-0000-4000-8000-000000000001",
    builtIn: false,
    grants: [],
    coreGrants: [],
    codeGrants: [],
    operations: [],
    ...profile,
  };
}

function grant(object: string, scope: string): PermissionProfile["grants"][number] {
  return {
    key: `${object}.${scope}`,
    object,
    actions: ["read"],
    scope,
    fields: null,
    fieldsWildcard: false,
    sensitiveFields: null,
    onlyRecords: null,
    hasOnlyRecords: false,
  };
}

const OBJECTS = ["employee", "terms", "time_off", "working_pattern", "process_run", "document"].map(
  (object) => ({ object, actions: ["read", "create", "update", "delete", "act_as"] }),
);

const OPERATIONS = [
  { key: "MANAGE_WORKSPACE", module: null, label: null },
  { key: "MANAGE_PERMISSIONS", module: null, label: null },
];
