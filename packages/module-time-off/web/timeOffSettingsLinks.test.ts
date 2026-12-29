import { expect, test } from "vitest";

import { timeOffSettingsLinks } from "./timeOffSettingsLinks";

const pathsFor = (...operations: string[]) => timeOffSettingsLinks(operations).map(({ to }) => to);

test("offers no company settings to someone who manages none", () => {
  expect(pathsFor("timeOff.BOOK")).toEqual([]);
});

test("offers each settings page to who may open it", () => {
  expect(pathsFor("timeOff.MANAGE_SETTINGS")).toEqual(["/settings/time-off"]);
  expect(pathsFor("employees.MANAGE_TERMS")).toEqual(["/settings/terms"]);
  expect(pathsFor("MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS")).toEqual([
    "/settings/time-off",
    "/settings/terms",
  ]);
});
