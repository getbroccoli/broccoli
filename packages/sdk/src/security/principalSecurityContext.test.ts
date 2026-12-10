import { expect, it } from "vitest";

import type { EmployeeDirectory } from "./employeeDirectory";
import { PERMISSION_PROFILES, type Grant, type Scope } from "./permissions";
import { PrincipalSecurityContext } from "./principalSecurityContext";
import type { RecordValue, SignedInUser } from "./securityContext";

it("allows a self wildcard to change the employee's job title", async () => {
  const ctx = withEmployeeUpdate("self");

  await expect(ctx.requireWrite("employee", [employeeId], ["jobTitle"])).resolves.toBeUndefined();
});

it.each(["managerId", "email"])(
  "refuses a self wildcard changing the employee's %s",
  async (field) => {
    const ctx = withEmployeeUpdate("self");

    await expect(ctx.requireWrite("employee", [employeeId], [field])).rejects.toMatchObject({
      code: "FORBIDDEN",
      fieldErrors: [{ field, code: "not_allowed" }],
    });
  },
);

it("allows a direct reports wildcard to change a report's manager", async () => {
  const ctx = withEmployeeUpdate("direct_reports");

  await expect(ctx.requireWrite("employee", [reportId], ["managerId"])).resolves.toBeUndefined();
});

it("refuses a module operation the caller lacks with the general refusal", () => {
  const ctx = withEmployeeUpdate("self");

  expect(() => ctx.require("timeOff.MANAGE_SETTINGS")).toThrowError(
    expect.objectContaining({ code: "FORBIDDEN", message: "You are not allowed to do this." }),
  );
});

it("a grant without onlyRecords reaches an ordinary value but not a sensitive one", async () => {
  const ctx = withDocumentRead({
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "all",
  });

  expect(await ctx.recordValueScope("document", "read", CONTRACT)).toBe("all");
  expect(await ctx.recordValueScope("document", "read", FIT_NOTES)).toBe("none");
});

it("a grant naming a sensitive value reaches it", async () => {
  const ctx = withDocumentRead({
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "self",
    onlyRecords: { category: ["fit_notes"] },
  });

  expect(await ctx.recordValueScope("document", "read", FIT_NOTES)).toEqual(["public", employeeId]);
  expect(await ctx.recordValueScope("document", "read", CONTRACT)).toBe("none");
});

it.each([
  ["another property", { status: ["contract"] }],
  ["several properties", { category: ["contract"], status: ["contract"] }],
  ["a non-list", { category: "contract" }],
  ["an empty list", { category: [] }],
  ["only unknown values", { category: ["unknown_key"] }],
])("a grant naming %s reaches nothing", async (_, onlyRecords) => {
  const ctx = withDocumentRead({
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: onlyRecords as unknown as Grant["onlyRecords"],
  });

  expect(await ctx.recordValueScope("document", "read", CONTRACT)).toBe("none");
});

it("recordScope ignores a grant narrowed by onlyRecords", async () => {
  const ctx = withDocumentRead({
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "all",
    onlyRecords: { category: ["contract"] },
  });

  expect(await ctx.recordScope("document", "read")).toBe("none");
});

it("while acting as someone, a self grant narrowed by onlyRecords reaches nothing", async () => {
  const ctx = withDocumentRead(
    {
      key: "custom.read",
      object: "document",
      actions: ["read"],
      scope: "self",
      onlyRecords: { category: ["contract"] },
    },
    {
      userId: "user-2",
      email: "admin@example.com",
      isOwner: false,
      permissionProfiles: ["ADMIN"],
      employeeId: "employee-9",
    },
  );

  expect(await ctx.recordValueScope("document", "read", CONTRACT)).toBe("none");
});

it("direct_reports reaches only depth-1 reports", async () => {
  const ctx = withDocumentRead({
    key: "custom.read",
    object: "document",
    actions: ["read"],
    scope: "direct_reports",
    onlyRecords: { category: ["contract"] },
  });

  expect(await ctx.recordValueScope("document", "read", CONTRACT)).toEqual(["public", reportId]);
});

it("system reaches every value", async () => {
  const ctx = PrincipalSecurityContext.system();

  expect(await ctx.recordValueScope("document", "read", FIT_NOTES)).toBe("all");
});

it("gives the owner a sensitive record value no grant names", async () => {
  const ctx = PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "owner@example.com",
      isOwner: true,
      permissionProfiles: ["EMPLOYEE", "OWNER"],
      employeeId,
    },
    directory,
  );

  expect(await ctx.recordValueScope("document", "read", VISA_LETTERS)).toBe("all");
});

it("gives an owner acting as an employee only that employee's named values", async () => {
  const ctx = PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "owner@example.com",
      isOwner: false,
      permissionProfiles: ["EMPLOYEE"],
      employeeId,
    },
    directory,
    {
      actor: {
        userId: "user-1",
        email: "owner@example.com",
        isOwner: true,
        permissionProfiles: ["EMPLOYEE", "OWNER"],
        employeeId: "employee-9",
      },
    },
  );

  expect(await ctx.recordValueScope("document", "read", CERTIFICATES)).toEqual([
    "public",
    reportId,
    secondLevelReportId,
  ]);
  expect(await ctx.recordValueScope("document", "read", VISA_LETTERS)).toBe("none");
});

const employeeId = "employee-1";
const reportId = "employee-2";
const secondLevelReportId = "employee-3";
const CONTRACT: RecordValue = { property: "category", value: "contract", sensitive: false };
const FIT_NOTES: RecordValue = { property: "category", value: "fit_notes", sensitive: true };
const CERTIFICATES: RecordValue = { property: "category", value: "certificates", sensitive: false };
const VISA_LETTERS: RecordValue = {
  property: "category",
  value: "custom.visa-letters",
  sensitive: true,
};
const directory: EmployeeDirectory = {
  employeeIdOfUser: () => Promise.resolve(employeeId),
  managersAbove: () => Promise.resolve(new Map()),
  reportsBelow: () =>
    Promise.resolve([
      { id: reportId, depth: 1 },
      { id: secondLevelReportId, depth: 2 },
    ]),
  ownersEmployeeId: () => Promise.resolve(null),
  usersOfEmployees: () => Promise.resolve(new Map()),
};

function withEmployeeUpdate(scope: Scope) {
  return PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "employee@example.com",
      isOwner: false,
      permissionProfiles: ["EMPLOYEE", "custom.editor"],
      employeeId,
    },
    directory,
    {
      profiles: {
        ...PERMISSION_PROFILES,
        "custom.editor": {
          builtIn: false,
          grants: [
            { key: "custom.update", object: "employee", actions: ["update"], scope, fields: "*" },
          ],
          operations: [],
        },
      },
    },
  );
}

/** A user holding only `grant`; with `actor`, that signed-in user acting as them. */
function withDocumentRead(grant: Grant, actor?: SignedInUser) {
  return PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "employee@example.com",
      isOwner: false,
      permissionProfiles: ["custom.reader"],
      employeeId,
    },
    directory,
    {
      profiles: {
        ...PERMISSION_PROFILES,
        "custom.reader": { builtIn: false, grants: [grant], operations: [] },
      },
      actor,
    },
  );
}
