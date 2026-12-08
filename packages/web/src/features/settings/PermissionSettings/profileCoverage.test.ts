import { expect, it } from "vitest";

import type { PermissionProfile } from "../cache";
import { profileCoverage } from "./profileCoverage";

const EMPLOYEE = ["employee", ["read", "create", "update", "delete", "act_as"]] as const;

it("names the actions and who they reach for an object", () => {
  const profile = profileWith([grant({ actions: ["update"], scope: "direct_reports" })]);

  expect(profileCoverage(profile, [object(...EMPLOYEE)])).toBe("Profiles: Edit (Direct reports)");
});

it("keeps each scope's actions together", () => {
  const profile = profileWith([
    grant({ actions: ["read"], scope: "all" }),
    grant({ actions: ["update"], scope: "direct_reports" }),
  ]);

  expect(profileCoverage(profile, [object(...EMPLOYEE)])).toBe(
    "Profiles: Edit (Direct reports); View (Everyone)",
  );
});

it("leaves out a grant on an object the editor no longer offers", () => {
  const profile = profileWith([
    grant({ object: "retired_object", actions: ["read"], scope: "all" }),
    grant({ actions: ["read"], scope: "all" }),
  ]);

  expect(profileCoverage(profile, [object(...EMPLOYEE)])).toBe("Profiles: View (Everyone)");
});

it("names the profile's operations after what it covers", () => {
  const profile = profileWith([], ["MANAGE_PERMISSIONS"]);

  expect(profileCoverage(profile, [object(...EMPLOYEE)])).toBe("Also permissions");
});

it("says no permissions when neither a grant nor an operation applies", () => {
  expect(profileCoverage(profileWith([]), [object(...EMPLOYEE)])).toBe("No permissions");
});

function profileWith(
  grants: PermissionProfile["grants"],
  operations: string[] = [],
): Pick<PermissionProfile, "grants" | "operations"> {
  return { grants, operations };
}

function grant({
  actions,
  scope,
  object = "employee",
}: Pick<PermissionProfile["grants"][number], "actions" | "scope"> &
  Partial<
    Pick<PermissionProfile["grants"][number], "object">
  >): PermissionProfile["grants"][number] {
  return {
    key: "grant",
    object,
    actions: [...actions],
    scope,
    fields: null,
    sensitiveFields: null,
  };
}

function object(id: string, actions: readonly string[]) {
  return { object: id, actions };
}
