import { expect, it } from "vitest";

import { allowedSettingsPaths } from "./allowedSettingsPaths";

const PARTS = [{ to: "/settings/time-off", operation: "timeOff.MANAGE_SETTINGS" }];

it("lets a holder of time off settings only open the time off page", () => {
  const me = { operations: ["timeOff.MANAGE_SETTINGS"] };

  expect(allowedSettingsPaths(me, PARTS, [], false, "SELF_HOSTED")).toEqual(["/settings/time-off"]);
});

it("lists terms, held parts, module options and permissions in menu order", () => {
  const me = {
    operations: ["employees.MANAGE_TERMS", "timeOff.MANAGE_SETTINGS", "MANAGE_PERMISSIONS"],
  };

  expect(
    allowedSettingsPaths(me, PARTS, ["/settings/modules/example"], false, "SELF_HOSTED"),
  ).toEqual([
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

  expect(allowedSettingsPaths(me, PARTS, [], false, "SELF_HOSTED")).not.toContain(
    "/settings/email",
  );
});

it("drops permissions while acting as someone else", () => {
  const me = { operations: ["MANAGE_PERMISSIONS"] };

  expect(allowedSettingsPaths(me, PARTS, [], true, "SELF_HOSTED")).toEqual([]);
});

it("opens Documents to a holder of documents.MANAGE_CATEGORIES, not while acting", () => {
  const me = { operations: ["documents.MANAGE_CATEGORIES"] };

  expect(allowedSettingsPaths(me, PARTS, [], false, "SELF_HOSTED")).toEqual([
    "/settings/documents",
  ]);
  expect(allowedSettingsPaths(me, PARTS, [], true, "SELF_HOSTED")).toEqual([]);
});

it("hides Modules in a sandbox even for an admin who can turn modules on and off", () => {
  const me = { operations: ["TURN_MODULES_ON_AND_OFF"] };

  expect(allowedSettingsPaths(me, PARTS, [], false, "SANDBOX")).toEqual([]);
});
