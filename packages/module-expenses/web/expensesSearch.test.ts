import { expect, test } from "vitest";

import { expensesSearch, formerManagementSearch } from "./expensesSearch";

const AISHA = "019b0000-0000-7000-8000-000000000001";

test("keeps the tab, the view and the page, and drops anything else", () => {
  expect(expensesSearch({ tab: "claims", after: "cursor" })).toEqual({
    tab: "claims",
    after: "cursor",
  });
  expect(expensesSearch({ view: "all", tab: "nope", after: "" })).toEqual({ view: "all" });
  expect(expensesSearch({ after: 7 })).toEqual({});
});

test("keeps the view and filters of everyone's claims, and drops them from a personal tab", () => {
  const filtered = { view: "paid", employee: AISHA, from: "2026-09-01" };

  expect(expensesSearch({ tab: "everyones-claims", ...filtered })).toEqual({
    tab: "everyones-claims",
    ...filtered,
  });
  expect(expensesSearch({ tab: "claims", ...filtered })).toEqual({ tab: "claims" });
});

test("an old Management address opens the same tab, view, filters and page", () => {
  expect(formerManagementSearch({})).toEqual({ tab: "everyones-claims" });
  expect(formerManagementSearch({ view: "paid", employee: AISHA, after: "cursor" })).toEqual({
    tab: "everyones-claims",
    view: "paid",
    employee: AISHA,
    after: "cursor",
  });
  expect(formerManagementSearch({ tab: "expenses" })).toEqual({ tab: "everyones-expenses" });
});
