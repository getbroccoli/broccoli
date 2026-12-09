import { expect, it } from "vitest";

import type { EmployeeDirectory } from "./employeeDirectory";
import { PERMISSION_PROFILES, type Scope } from "./permissions";
import { PrincipalSecurityContext } from "./principalSecurityContext";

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

const employeeId = "employee-1";
const reportId = "employee-2";
const directory: EmployeeDirectory = {
  employeeIdOfUser: () => Promise.resolve(employeeId),
  managersAbove: () => Promise.resolve(new Map()),
  reportsBelow: () => Promise.resolve([{ id: reportId, depth: 1 }]),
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
