import { expect, test } from "vitest";

import { visibleInSection } from "./appMenuSections";

const finance = { requiresProfile: "expenses.FINANCE" };

test("an item that asks for a profile shows for its holders, Admin and Owner", () => {
  expect(visibleInSection(finance, ["EMPLOYEE", "expenses.FINANCE"])).toBe(true);
  expect(visibleInSection(finance, ["ADMIN"])).toBe(true);
  expect(visibleInSection(finance, ["OWNER"])).toBe(true);
  expect(visibleInSection(finance, ["EMPLOYEE"])).toBe(false);
});

test("an item with no profile shows for everyone, a bare MANAGEMENT item does not", () => {
  expect(visibleInSection({}, ["EMPLOYEE"])).toBe(true);
  expect(visibleInSection({ section: "MANAGEMENT" }, ["EMPLOYEE"])).toBe(false);
  expect(visibleInSection({ section: "MANAGEMENT" }, ["ADMIN"])).toBe(true);
});
