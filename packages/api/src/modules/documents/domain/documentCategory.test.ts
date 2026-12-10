import { expect, it } from "vitest";

import {
  PERMISSION_PROFILES,
  type Grant,
  type ProfileDefinitions,
} from "@getbroccoli/sdk/security";

import { categoryReach, gainsIfOrdinary, parseDocumentCategoryName } from "./documentCategory";

it("trims and normalises a name and refuses an empty, long or control-character one", () => {
  expect(parseDocumentCategoryName("  Visa letters  ")).toBe("Visa letters");
  expect(parseDocumentCategoryName("Cafe\u0301 receipts")).toBe("Caf\u00e9 receipts");
  expect(parseDocumentCategoryName("x".repeat(100))).toBe("x".repeat(100));

  expect(() => parseDocumentCategoryName("   ")).toThrowError(nameError("required"));
  expect(() => parseDocumentCategoryName("x".repeat(101))).toThrowError(nameError("too_long"));
  expect(() => parseDocumentCategoryName("Visa\u0007letters")).toThrowError(nameError("invalid"));
  expect(() => parseDocumentCategoryName("Visa\nletters")).toThrowError(nameError("invalid"));
});

it("lists Admin on all and Employee on self as reaching Contract", () => {
  expect(categoryReach(PERMISSION_PROFILES, { key: "contract", sensitive: false })).toEqual([
    { profileKey: "EMPLOYEE", profileLabel: "Employee", scopes: ["self"] },
    { profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] },
  ]);
});

it("lists only the profiles whose grants name a sensitive category", () => {
  expect(categoryReach(WITH_MANAGERS, { key: "payslips", sensitive: true })).toEqual([
    { profileKey: "EMPLOYEE", profileLabel: "Employee", scopes: ["self"] },
  ]);
});

it("lists Admin and a broad managers profile as gaining Payslips, not Employee", () => {
  expect(gainsIfOrdinary(WITH_MANAGERS, { key: "payslips", sensitive: true })).toEqual([
    { profileKey: "ADMIN", profileLabel: "Admin", scopes: ["all"] },
    { profileKey: "custom.managers", profileLabel: "Managers", scopes: ["direct_reports"] },
  ]);
});

it("lists nobody as gaining an ordinary category", () => {
  expect(gainsIfOrdinary(WITH_MANAGERS, { key: "payslips", sensitive: false })).toEqual([]);
});

it("leaves out a deactivated profile and the owner", () => {
  const adminDeactivated: ProfileDefinitions = {
    ...PERMISSION_PROFILES,
    ADMIN: { builtIn: true, grants: [], operations: [] },
  };

  expect(categoryReach(adminDeactivated, { key: "contract", sensitive: false })).toEqual([
    { profileKey: "EMPLOYEE", profileLabel: "Employee", scopes: ["self"] },
  ]);
});

/** A custom profile reading every document of the holder's direct reports, naming no category. */
const MANAGERS_READ: Grant = {
  key: "custom.read",
  object: "document",
  actions: ["read"],
  scope: "direct_reports",
};

const WITH_MANAGERS: ProfileDefinitions = {
  ...PERMISSION_PROFILES,
  "custom.managers": {
    builtIn: false,
    label: "Managers",
    grants: [MANAGERS_READ],
    operations: [],
  },
};

/** Matches the refusal of a name for the given reason. */
function nameError(code: string): unknown {
  return expect.objectContaining({ code: "INVALID_INPUT", fieldErrors: [{ field: "name", code }] });
}
