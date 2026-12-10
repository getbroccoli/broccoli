import { expect, it } from "vitest";

import { parseGivenProfiles, PERMISSION_PROFILES, profilesOf } from "./permissions";

it("lists held profiles in definition order and hides profiles of unloaded modules", () => {
  expect(
    profilesOf(["example.BOOKER", "off.MANAGER", "ADMIN", "example.DISPATCHER"], true, definitions),
  ).toEqual(["EMPLOYEE", "ADMIN", "OWNER", "example.DISPATCHER", "example.BOOKER"]);
});

it("ignores a stored OWNER profile for someone who is not the owner", () => {
  expect(profilesOf(["OWNER"], false)).toEqual(["EMPLOYEE"]);
});

it("accepts Admin using the default built-in profiles", () => {
  expect(parseGivenProfiles(["ADMIN"])).toEqual(["ADMIN"]);
});

it("stores each assigned profile once and leaves out the default profile", () => {
  expect(
    parseGivenProfiles(["EMPLOYEE", "example.DISPATCHER", "example.DISPATCHER"], definitions),
  ).toEqual(["example.DISPATCHER"]);
});

it("refuses assigning the owner profile or an unknown profile", () => {
  for (const profile of ["OWNER", "example.UNKNOWN"]) {
    expect(() => parseGivenProfiles([profile], definitions)).toThrowError(
      expect.objectContaining({
        code: "INVALID_INPUT",
        fieldErrors: [{ field: "profiles", code: "not_assignable" }],
      }),
    );
  }
});

it("gives ADMIN and OWNER the MANAGE_PERMISSIONS operation and not EMPLOYEE", () => {
  expect(PERMISSION_PROFILES.ADMIN.operations).toContain("MANAGE_PERMISSIONS");
  expect(PERMISSION_PROFILES.OWNER.operations).toContain("MANAGE_PERMISSIONS");
  expect(PERMISSION_PROFILES.EMPLOYEE.operations).not.toContain("MANAGE_PERMISSIONS");
});

it("Admin and Owner hold document.manage.all; Employee reads its own and its reports' documents", () => {
  const manageAll = {
    key: "document.manage.all",
    object: "document",
    actions: ["create", "read", "update", "delete"],
    scope: "all",
    fields: "*",
  };
  expect(PERMISSION_PROFILES.ADMIN.grants).toContainEqual(manageAll);
  expect(PERMISSION_PROFILES.OWNER.grants).toContainEqual(manageAll);
  expect(
    PERMISSION_PROFILES.EMPLOYEE.grants
      .filter(({ object }) => object === "document")
      .map(({ key }) => key),
  ).toEqual(["document.read.self", "document.read.reports"]);
});

const moduleProfile = { builtIn: false, grants: [], operations: [] };
const definitions = {
  ...PERMISSION_PROFILES,
  "example.DISPATCHER": moduleProfile,
  "example.BOOKER": moduleProfile,
};
