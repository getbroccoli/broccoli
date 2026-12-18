import { expect, test } from "vitest";

import { visibleInSection } from "./appMenuSections";

const finance = { section: "MANAGEMENT" as const, requiresProfile: "expenses.FINANCE" };

test("Management Expenses shows for Finance, Admin and Owner", () => {
  expect(visibleInSection(finance, ["EMPLOYEE", "expenses.FINANCE"])).toBe(true);
  expect(visibleInSection(finance, ["ADMIN"])).toBe(true);
  expect(visibleInSection(finance, ["OWNER"])).toBe(true);
  expect(visibleInSection(finance, ["EMPLOYEE"])).toBe(false);
});

test("a main item with no profile shows for everyone, a bare Management item does not", () => {
  expect(visibleInSection({}, ["EMPLOYEE"])).toBe(true);
  expect(visibleInSection({ section: "MANAGEMENT" }, ["EMPLOYEE"])).toBe(false);
  expect(visibleInSection({ section: "MANAGEMENT" }, ["ADMIN"])).toBe(true);
});
