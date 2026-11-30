import { expect, it } from "vitest";

import { nextPage, setupStepPage } from "./setupSteps";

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
