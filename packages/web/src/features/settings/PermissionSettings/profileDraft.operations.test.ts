import { expect, it } from "vitest";

import {
  operationEdited,
  operationInputsOf,
  resetOperation,
  toggleOperation,
} from "./profileDraft";

it("ticking an operation adds it to the draft", () => {
  expect(toggleOperation(["MANAGE_WORKSPACE"], "timeOff.MANAGE_SETTINGS", true)).toEqual([
    "MANAGE_WORKSPACE",
    "timeOff.MANAGE_SETTINGS",
  ]);
});

it("unticking an operation removes it from the draft", () => {
  expect(
    toggleOperation(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], "MANAGE_WORKSPACE", false),
  ).toEqual(["timeOff.MANAGE_SETTINGS"]);
});

it("marks a built-in operation that differs from code as edited", () => {
  const profile = { builtIn: true, codeOperations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  expect(operationEdited(profile, ["MANAGE_WORKSPACE"], "MANAGE_PERMISSIONS")).toBe(true);
});

it("marks a built-in operation that matches code as not edited", () => {
  const profile = { builtIn: true, codeOperations: ["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"] };

  expect(operationEdited(profile, ["MANAGE_WORKSPACE"], "MANAGE_WORKSPACE")).toBe(false);
});

it("never marks a custom profile's operation as edited", () => {
  const profile = { builtIn: false, codeOperations: [] };

  expect(operationEdited(profile, ["timeOff.MANAGE_SETTINGS"], "timeOff.MANAGE_SETTINGS")).toBe(
    false,
  );
});

it("resetting an operation puts back code's choice", () => {
  expect(
    resetOperation(["MANAGE_WORKSPACE"], "MANAGE_PERMISSIONS", [
      "MANAGE_WORKSPACE",
      "MANAGE_PERMISSIONS",
    ]),
  ).toEqual(["MANAGE_WORKSPACE", "MANAGE_PERMISSIONS"]);
});

it("omits operations from a draft that keeps the loaded ones", () => {
  const saved = { operations: ["timeOff.MANAGE_SETTINGS", "MANAGE_WORKSPACE"] };

  expect(operationInputsOf(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], saved)).toBeUndefined();
});

it("sends every draft operation once one changes", () => {
  const saved = { operations: ["MANAGE_WORKSPACE"] };

  expect(operationInputsOf(["MANAGE_WORKSPACE", "timeOff.MANAGE_SETTINGS"], saved)).toEqual([
    "MANAGE_WORKSPACE",
    "timeOff.MANAGE_SETTINGS",
  ]);
});
