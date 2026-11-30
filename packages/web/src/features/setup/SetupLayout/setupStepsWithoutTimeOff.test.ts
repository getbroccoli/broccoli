import { expect, it } from "vitest";

import { backReopensReview, nextPage, setupStepPage } from "./setupSteps";

it.each([
  ["review", "SELF_HOSTED", "/setup/who"],
  ["review", "MANAGED", "/setup/who"],
] as const)("continues from %s in %s straight to %s without time off", (page, mode, expected) => {
  expect(nextPage(page, { mode, hasOwner: mode === "MANAGED", enabledModules: new Set() })).toBe(
    expected,
  );
});

it("enters the owner step of a build without time off on its Who page", () => {
  expect(
    setupStepPage("OWNER", { mode: "SELF_HOSTED", hasOwner: false, enabledModules: new Set() }),
  ).toBe("/setup/who");
});

it.each([
  ["SELF_HOSTED", false],
  ["MANAGED", true],
] as const)("reopens the review going back from Who in %s without time off", (mode, hasOwner) => {
  expect(backReopensReview("who", { mode, hasOwner, enabledModules: new Set() })).toBe(true);
});

it("goes back from Who to the time off step in a build with time off", () => {
  expect(
    backReopensReview("who", {
      mode: "SELF_HOSTED",
      hasOwner: false,
      enabledModules: new Set(["timeOff"]),
    }),
  ).toBe(false);
});
