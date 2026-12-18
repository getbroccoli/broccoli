import { expect, it } from "vitest";

import { expensesSettingsSearch } from "./expensesSettingsSearch";

it("keeps an empty search on Categories", () => {
  expect(expensesSettingsSearch({})).toEqual({});
  expect(expensesSettingsSearch({ tab: "categories" })).toEqual({});
});

it("reads the Options and Mileage tabs", () => {
  expect(expensesSettingsSearch({ tab: "options" })).toEqual({ tab: "options" });
  expect(expensesSettingsSearch({ tab: "mileage" })).toEqual({ tab: "mileage" });
});

it("shows Categories for an unknown tab", () => {
  expect(expensesSettingsSearch({ tab: "nope" })).toEqual({});
});
