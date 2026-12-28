import { expect, it } from "vitest";

import { expensesSettingsSearch } from "./expensesSettingsSearch";

it("keeps an empty search on Options, the first tab", () => {
  expect(expensesSettingsSearch({})).toEqual({});
  expect(expensesSettingsSearch({ tab: "options" })).toEqual({});
});

it("reads the Categories, Mileage, Per diem and Exports tabs", () => {
  expect(expensesSettingsSearch({ tab: "categories" })).toEqual({ tab: "categories" });
  expect(expensesSettingsSearch({ tab: "mileage" })).toEqual({ tab: "mileage" });
  expect(expensesSettingsSearch({ tab: "perDiem" })).toEqual({ tab: "perDiem" });
  expect(expensesSettingsSearch({ tab: "exports" })).toEqual({ tab: "exports" });
});

it("shows Options for an unknown tab", () => {
  expect(expensesSettingsSearch({ tab: "nope" })).toEqual({});
});
