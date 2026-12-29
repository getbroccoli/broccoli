import { expect, it } from "vitest";

import type { Mode } from "@/__generated__/graphql";

import { flow } from "./setupFlowFixture";
import { previousPage, type SetupFlow, stepViews } from "./setupSteps";

it("shows setup confirmation instead of account creation after reset", () => {
  const steps = stepViews("ready", flow("SELF_HOSTED", true));

  expect(steps.map(({ id }) => id)).toEqual([
    "company",
    "start",
    "ai",
    "people",
    "extra",
    "who",
    "ready",
  ]);
  expect(previousPage("ready", flow("SELF_HOSTED", true))).toBe("/setup/who");
});

it.each([
  [
    "company",
    "MANAGED",
    ["current", "later", "later", "later", "later", "later", "later"],
    ["later", "later"],
  ],
  [
    "import",
    "MANAGED",
    ["done", "done", "done", "current", "later", "later", "later"],
    ["current", "later"],
  ],
  [
    "review",
    "MANAGED",
    ["done", "done", "done", "current", "later", "later", "later"],
    ["done", "current"],
  ],
  [
    "ready",
    "MANAGED",
    ["done", "done", "done", "done", "done", "done", "current"],
    ["done", "done"],
  ],
  [
    "review",
    "SELF_HOSTED",
    ["done", "done", "done", "current", "later", "later", "later"],
    ["done", "current"],
  ],
  [
    "owner",
    "SELF_HOSTED",
    ["done", "done", "done", "done", "done", "done", "current"],
    ["done", "done"],
  ],
  [
    "ai",
    "SELF_HOSTED",
    ["done", "done", "current", "later", "later", "later", "later"],
    ["later", "later"],
  ],
  [
    "import",
    "SELF_HOSTED",
    ["done", "done", "done", "current", "later", "later", "later"],
    ["current", "later"],
  ],
] as const)(
  "marks the steps and People pages while on %s in %s",
  (page, mode, states, peopleStates) => {
    const steps = stepViews(page, flow(mode, mode === "MANAGED"));

    expect(steps.map(({ id }) => id)).toEqual(
      ["company", "start", "ai", "people", "extra", "who"].concat(lastStep(mode)),
    );
    expect(steps.map(({ state }) => state)).toEqual(states);
    const people = steps.find(({ id }) => id === "people")!;
    expect(people.pages.map(({ id }) => id)).toEqual(["import", "review"]);
    expect(people.pages.map(({ state }) => state)).toEqual(peopleStates);
  },
);

it.each(["SELF_HOSTED", "MANAGED"] as const)(
  "gives Time off and Who their own steps in %s",
  (mode) => {
    const views = stepViews("extra", flow(mode, mode === "MANAGED"));
    expect(views.map(({ id }) => id)).toEqual(
      ["company", "start", "ai", "people", "extra", "who"].concat(lastStep(mode)),
    );
    expect(views.find(({ id }) => id === "people")).toMatchObject({ state: "done" });
    expect(views.find(({ id }) => id === "extra")).toMatchObject({
      id: "extra",
      state: "current",
      pages: [],
    });
    expect(views.find(({ id }) => id === "who")).toMatchObject({
      id: "who",
      state: "later",
      pages: [],
    });

    const who = stepViews("who", flow(mode, mode === "MANAGED"));
    expect(who.find(({ id }) => id === "extra")).toMatchObject({
      id: "extra",
      state: "done",
      pages: [],
    });
    expect(who.find(({ id }) => id === "who")).toMatchObject({
      id: "who",
      state: "current",
      pages: [],
    });
  },
);

it.each([
  ["SELF_HOSTED", false, true],
  ["SELF_HOSTED", false, false],
  ["SELF_HOSTED", true, true],
  ["SELF_HOSTED", true, false],
  ["MANAGED", false, true],
  ["MANAGED", false, false],
  ["MANAGED", true, true],
  ["MANAGED", true, false],
] as const)(
  "shows only Company and How to start while the Demo data card is chosen in %s",
  (mode, fresh, withModulePage) => {
    const steps = stepViews("start", flow(mode, mode === "MANAGED", fresh, true, withModulePage));

    expect(steps.map(({ id }) => id)).toEqual(["company", "start"]);
    expect(steps.map(({ state }) => state)).toEqual(["done", "current"]);
  },
);

it.each([
  [
    "SELF_HOSTED",
    "import",
    false,
    ["company", "start", "ai", "import", "review", "extra", "who", "owner"],
  ],
  [
    "MANAGED",
    "import",
    true,
    ["company", "start", "ai", "import", "review", "extra", "who", "ready"],
  ],
  ["SELF_HOSTED", "fresh", false, ["company", "start", "ai", "owner"]],
  ["MANAGED", "fresh", true, ["company", "start", "ai", "ready"]],
] as const)("lists the %s %s setup pages in order", (mode, path, hasOwner, pages) => {
  expect(pageIds(flow(mode, hasOwner, path === "fresh"))).toEqual(pages);
});

/** The pages in order: each step's pages, or the step itself when it has none. */
function pageIds(setupFlow: SetupFlow): string[] {
  return stepViews("company", setupFlow).flatMap((step) =>
    step.pages.length ? step.pages.map((page) => page.id) : [step.id],
  );
}

/** The step that ends setup: a new owner's account, or the finish of one who has it already. */
function lastStep(mode: Mode): "owner" | "ready" {
  return mode === "SELF_HOSTED" ? "owner" : "ready";
}
