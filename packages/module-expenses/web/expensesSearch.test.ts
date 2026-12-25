import { expect, test } from "vitest";

import { expensesSearch } from "./expensesSearch";

test("keeps the tab, the view and the page, and drops anything else", () => {
  expect(expensesSearch({ tab: "claims", after: "cursor" })).toEqual({
    tab: "claims",
    after: "cursor",
  });
  expect(expensesSearch({ view: "all", tab: "nope", after: "" })).toEqual({ view: "all" });
  expect(expensesSearch({ after: 7 })).toEqual({});
});
