import { expect, test } from "vitest";

import { canPayClaims } from "./financeAccess";

test("Finance, Admin and Owner pay claims; an employee does not", () => {
  expect(canPayClaims({ permissionProfiles: ["EMPLOYEE", "expenses.FINANCE"] })).toBe(true);
  expect(canPayClaims({ permissionProfiles: ["ADMIN"] })).toBe(true);
  expect(canPayClaims({ permissionProfiles: ["OWNER"] })).toBe(true);
  expect(canPayClaims({ permissionProfiles: ["EMPLOYEE"] })).toBe(false);
  expect(canPayClaims({})).toBe(false);
});
