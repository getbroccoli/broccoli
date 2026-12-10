import { expect, it } from "vitest";

import { allowedSettingsPaths } from "./allowedSettingsPaths";

const PARTS = [{ to: "/settings/time-off", operation: "timeOff.MANAGE_SETTINGS" }];

it("lets a holder of time off settings only open the time off page", () => {
  const me = { operations: ["timeOff.MANAGE_SETTINGS"] };

  expect(allowedSettingsPaths(me, PARTS, [], false)).toEqual(["/settings/time-off"]);
});

it("lists terms, held parts, module options and permissions in menu order", () => {
  const me = {
    operations: ["employees.MANAGE_TERMS", "timeOff.MANAGE_SETTINGS", "MANAGE_PERMISSIONS"],
  };

  expect(allowedSettingsPaths(me, PARTS, ["/settings/modules/example"], false)).toEqual([
    "/settings/terms",
    "/settings/time-off",
    "/settings/modules/example",
    "/settings/permissions",
  ]);
});

it("never lets a holder of every other operation open email settings", () => {
  const me = {
    operations: ["employees.MANAGE_TERMS", "timeOff.MANAGE_SETTINGS", "MANAGE_PERMISSIONS"],
  };

  expect(allowedSettingsPaths(me, PARTS, [], false)).not.toContain("/settings/email");
});

it("drops permissions while acting as someone else", () => {
  const me = { operations: ["MANAGE_PERMISSIONS"] };

  expect(allowedSettingsPaths(me, PARTS, [], true)).toEqual([]);
});

it("opens Documents to a holder of documents.MANAGE_CATEGORIES, not while acting", () => {
  const me = { operations: ["documents.MANAGE_CATEGORIES"] };

  expect(allowedSettingsPaths(me, PARTS, [], false)).toEqual(["/settings/documents"]);
  expect(allowedSettingsPaths(me, PARTS, [], true)).toEqual([]);
});
