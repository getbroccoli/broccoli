import { expect, it } from "vitest";

import type { EmployeeDirectory } from "./employeeDirectory";
import { PERMISSION_PROFILES, type Grant } from "./permissions";
import { PrincipalSecurityContext } from "./principalSecurityContext";
import type { RecordValue, SignedInUser } from "./securityContext";

it("reads SQL reach through the directory it was given", async () => {
  const ctx = withGrants([READ_REPORTS]);

  expect(await ctx.withDirectory!(after).recordScope("employee", "read")).not.toContain(reportId);
  expect(await ctx.recordScope("employee", "read")).toContain(reportId);
});

it("refuses a read of a record whose subject left the given reporting line", async () => {
  const ctx = withGrants([
    { ...READ_REPORTS, object: "document", onlyRecords: { category: ["contract"] } },
  ]);

  await expect(
    ctx.withDirectory!(after).requireInScope("document", "read", reportId, CONTRACT),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(ctx.requireInScope("document", "read", reportId, CONTRACT)).resolves.toBeUndefined();
});

it("refuses a delete of a record whose subject left the given reporting line", async () => {
  const ctx = withGrants([{ ...READ_REPORTS, object: "document", actions: ["delete"] }]);

  await expect(
    ctx.withDirectory!(after).requireInScope("document", "delete", reportId),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(ctx.requireInScope("document", "delete", reportId)).resolves.toBeUndefined();
});

it("refuses a record check while acting once the actor may no longer act as that employee", async () => {
  const ctx = actingAsReport([{ ...READ_REPORTS, scope: "self" }]);

  await expect(ctx.withDirectory!(after).recordScope("employee", "read")).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You are not allowed to do this.",
  });
  await expect(ctx.recordScope("employee", "read")).resolves.toContain(reportId);
});

it("keeps the acted-as employee's rights under the given directory", async () => {
  const ctx = PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "owner@example.com",
      isOwner: false,
      permissionProfiles: ["EMPLOYEE"],
      employeeId,
    },
    before,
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

  const bound = ctx.withDirectory!(before);

  expect(await bound.recordValueScope("document", "read", CERTIFICATES)).toEqual([
    "public",
    reportId,
  ]);
  expect(await bound.recordValueScope("document", "read", VISA_LETTERS)).toBe("none");
});

const employeeId = "employee-1";
const reportId = "employee-2";
const CONTRACT: RecordValue = { property: "category", value: "contract", sensitive: false };
const CERTIFICATES: RecordValue = { property: "category", value: "certificates", sensitive: false };
const VISA_LETTERS: RecordValue = {
  property: "category",
  value: "custom.visa-letters",
  sensitive: true,
};
const READ_REPORTS: Grant = {
  key: "custom.read",
  object: "employee",
  actions: ["read"],
  scope: "direct_reports",
};
const ACT_AS_REPORTS: Grant = {
  key: "custom.act_as",
  object: "employee",
  actions: ["act_as"],
  scope: "direct_reports",
};

/** Employee-1 manages employee-2 in `before` and no one in `after`; employee-2 manages no one. */
const before = directoryWithReports([{ id: reportId, depth: 1 }]);
const after = directoryWithReports([]);

function directoryWithReports(reports: { id: string; depth: number }[]): EmployeeDirectory {
  return {
    employeeIdOfUser: () => Promise.resolve(employeeId),
    managersAbove: () => Promise.resolve(new Map()),
    reportsBelow: (id) => Promise.resolve(id === employeeId ? reports : []),
    ownersEmployeeId: () => Promise.resolve(null),
    usersOfEmployees: () => Promise.resolve(new Map()),
  };
}

const profiles = (grants: Grant[]) => ({
  ...PERMISSION_PROFILES,
  "custom.granted": { builtIn: false, grants, operations: [] },
});

function withGrants(grants: Grant[]) {
  return PrincipalSecurityContext.user(
    {
      userId: "user-1",
      email: "manager@example.com",
      isOwner: false,
      permissionProfiles: ["custom.granted"],
      employeeId,
    },
    before,
    { profiles: profiles(grants) },
  );
}

/** Employee-1, who may act as their direct reports, acting as employee-2 holding `grants`. */
function actingAsReport(grants: Grant[]) {
  const actor: SignedInUser = {
    userId: "user-1",
    email: "manager@example.com",
    isOwner: false,
    permissionProfiles: ["custom.actor"],
    employeeId,
  };
  return PrincipalSecurityContext.user(
    { ...actor, permissionProfiles: ["custom.granted"], employeeId: reportId },
    before,
    {
      profiles: {
        ...profiles(grants),
        "custom.actor": { builtIn: false, grants: [ACT_AS_REPORTS], operations: [] },
      },
      actor,
    },
  );
}
