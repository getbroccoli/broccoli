import { expect, test } from "vitest";

import { allowedSearch, expensesSearch, formerManagementSearch } from "./expensesSearch";

test("keeps the tab and what its list holds in the address, and drops anything else", () => {
  const list = { view: "all", q: "train", group: "kind" };

  expect(expensesSearch({ tab: "claims", ...list, after: "cursor" })).toEqual({
    tab: "claims",
    ...list,
  });
  expect(expensesSearch({ tab: "nope", view: "all" })).toEqual({ view: "all" });
});

test("everyone's tabs open My expenses afresh for someone who does not pay claims", () => {
  const shared = { tab: "everyones-claims", view: "all" } as const;

  expect(allowedSearch(shared, false)).toEqual({});
  expect(allowedSearch(shared, true)).toEqual(shared);
  expect(allowedSearch({ tab: "claims", q: "rail" }, false)).toEqual({ tab: "claims", q: "rail" });
});

test("an old Management address opens the same tab and view", () => {
  expect(formerManagementSearch({})).toEqual({ tab: "everyones-claims" });
  expect(formerManagementSearch({ view: "paid", after: "cursor" })).toEqual({
    tab: "everyones-claims",
    view: "paid",
  });
  expect(formerManagementSearch({ tab: "expenses" })).toEqual({ tab: "everyones-expenses" });
});
