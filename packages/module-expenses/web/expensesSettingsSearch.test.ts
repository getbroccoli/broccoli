import { expect, it } from "vitest";

import { expensesSettingsSearch } from "./expensesSettingsSearch";

it("keeps the options settings tab", () => {
  expect(expensesSettingsSearch({ tab: "options" })).toEqual({ tab: "options" });
});

it("keeps the mileage settings tab", () => {
  expect(expensesSettingsSearch({ tab: "mileage" })).toEqual({ tab: "mileage" });
});

it("shows the default settings tab when none is given", () => {
  expect(expensesSettingsSearch({})).toEqual({});
});

it("shows the default settings tab for an unknown tab", () => {
  expect(expensesSettingsSearch({ tab: "nope" })).toEqual({});
});
