import { expect, it } from "vitest";

import { flow } from "./setupFlowFixture";
import { backReopensReview, nextPage, previousPage, setupStepPage } from "./setupSteps";

it.each([
  ["review", "SELF_HOSTED", "/setup/who"],
  ["review", "MANAGED", "/setup/who"],
] as const)(
  "continues from %s in %s straight to %s without module pages",
  (page, mode, expected) => {
    expect(
      nextPage(page, { mode, hasOwner: mode === "MANAGED", fresh: false, modulePages: [] }),
    ).toBe(expected);
  },
);

it("enters the owner step of a build without module pages on its Who page", () => {
  expect(
    setupStepPage("OWNER", { mode: "SELF_HOSTED", hasOwner: false, fresh: false, modulePages: [] }),
  ).toBe("/setup/who");
});

it.each([
  ["SELF_HOSTED", false],
  ["MANAGED", true],
] as const)(
  "reopens the review going back from Who in %s without module pages",
  (mode, hasOwner) => {
    expect(backReopensReview("who", { mode, hasOwner, fresh: false, modulePages: [] })).toBe(true);
  },
);

it.each([
  ["SELF_HOSTED", false],
  ["MANAGED", true],
] as const)(
  "gives Who in %s without module pages the review as its Back destination",
  (mode, hasOwner) => {
    expect(previousPage("who", { mode, hasOwner, fresh: false, modulePages: [] })).toBe(
      "/setup/import/review",
    );
  },
);

it("goes back from Who to a module's page in a build with one", () => {
  expect(
    backReopensReview("who", {
      mode: "SELF_HOSTED",
      hasOwner: false,
      fresh: false,
      modulePages: [{ id: "extra", title: "Extra", path: "/setup/time-off" }],
    }),
  ).toBe(false);
});

it.each([
  ["owner", "SELF_HOSTED", false],
  ["owner", "SELF_HOSTED", true],
  ["ready", "MANAGED", false],
  ["ready", "MANAGED", true],
] as const)(
  "reopens the review and lands on How to start going back from %s on the fresh path in %s",
  (page, mode, withModulePage) => {
    const setupFlow = flow(mode, mode === "MANAGED", true, false, withModulePage);

    expect(backReopensReview(page, setupFlow)).toBe(true);
    expect(previousPage(page, setupFlow)).toBe("/setup/start");
  },
);
