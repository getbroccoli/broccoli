import { isRedirect } from "@tanstack/react-router";
import { assert, expect, it } from "vitest";

import type { Mode } from "@/__generated__/graphql";

import {
  nextPage,
  previousPage,
  requireFinishedSetup,
  requireSetupPage,
  type SetupFlow,
  setupStepPage,
  stepViews,
} from "./setupSteps";

/** A setup flow in a build with a module that has its own setup page. */
const flow = (mode: Mode, hasOwner: boolean, fresh = false): SetupFlow => ({
  mode,
  hasOwner,
  fresh,
  modulePages: [{ id: "extra", title: "Extra", path: "/setup/time-off" }],
});

it.each([
  ["COMPANY", "SELF_HOSTED", "/setup/company"],
  ["IMPORT", "SELF_HOSTED", "/setup/start"],
  ["OWNER", "SELF_HOSTED", "/setup/time-off"],
  ["DONE", "SELF_HOSTED", "/"],
  ["COMPANY", "MANAGED", "/setup/company"],
  ["IMPORT", "MANAGED", "/setup/start"],
  ["READY", "MANAGED", "/setup/time-off"],
  ["DONE", "MANAGED", "/"],
] as const)("enters %s in %s through %s", (step, mode, expected) => {
  expect(setupStepPage(step, flow(mode, mode === "MANAGED"))).toBe(expected);
});

it.each([
  ["company", "SELF_HOSTED", undefined],
  ["start", "SELF_HOSTED", "/setup/company"],
  ["ai", "SELF_HOSTED", "/setup/start"],
  ["import", "SELF_HOSTED", "/setup/ai"],
  ["review", "SELF_HOSTED", "/setup/import"],
  ["extra", "SELF_HOSTED", undefined],
  ["who", "SELF_HOSTED", "/setup/time-off"],
  ["owner", "SELF_HOSTED", "/setup/who"],
  ["company", "MANAGED", undefined],
  ["start", "MANAGED", "/setup/company"],
  ["import", "MANAGED", "/setup/start"],
  ["review", "MANAGED", "/setup/import"],
  ["extra", "MANAGED", undefined],
  ["who", "MANAGED", "/setup/time-off"],
  ["ready", "MANAGED", "/setup/who"],
] as const)("gives %s in %s the Back destination %s", (page, mode, expected) => {
  expect(previousPage(page, flow(mode, mode === "MANAGED"))).toBe(expected);
});

it.each([
  ["company", "SELF_HOSTED", "/setup/start"],
  ["start", "SELF_HOSTED", "/setup/ai"],
  ["ai", "SELF_HOSTED", "/setup/import"],
  ["import", "SELF_HOSTED", "/setup/import/review"],
  ["review", "SELF_HOSTED", "/setup/time-off"],
  ["extra", "SELF_HOSTED", "/setup/who"],
  ["who", "SELF_HOSTED", "/setup"],
  ["owner", "SELF_HOSTED", "/"],
  ["company", "MANAGED", "/setup/start"],
  ["start", "MANAGED", "/setup/import"],
  ["import", "MANAGED", "/setup/import/review"],
  ["review", "MANAGED", "/setup/time-off"],
  ["extra", "MANAGED", "/setup/who"],
  ["who", "MANAGED", "/setup/ready"],
  ["ready", "MANAGED", "/"],
] as const)("continues from %s in %s to %s", (page, mode, expected) => {
  expect(nextPage(page, flow(mode, mode === "MANAGED"))).toBe(expected);
});

it.each([
  ["company", "/setup/start"],
  ["review", "/setup/time-off"],
  ["extra", "/setup/who"],
  ["who", "/setup/ready"],
  ["ready", "/"],
] as const)("continues from %s after reset to %s", (page, destination) => {
  expect(nextPage(page, flow("SELF_HOSTED", true))).toBe(destination);
});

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

it("sends a signed-out visitor without setup to login with their destination", () => {
  const href = "/setup/import?source=slack";
  let caught: unknown;

  try {
    requireSetupPage("import", {
      context: {
        me: null,
        holdsSetup: false,
        setupStep: "COMPANY",
        setupFlow: flow("SELF_HOSTED", false),
      },
      location: { href },
    });
  } catch (error) {
    caught = error;
  }

  assert(isRedirect(caught));
  expect(caught.options).toMatchObject({
    to: "/login",
    search: { redirect: href },
    replace: true,
  });
});

it.each([
  ["company", "COMPANY", "SELF_HOSTED", null, true],
  ["company", "IMPORT", "SELF_HOSTED", null, true],
  ["start", "IMPORT", "SELF_HOSTED", null, true],
  ["ai", "IMPORT", "SELF_HOSTED", null, true],
  ["import", "IMPORT", "SELF_HOSTED", null, true],
  ["review", "IMPORT", "SELF_HOSTED", null, true],
  ["extra", "OWNER", "SELF_HOSTED", null, true],
  ["who", "OWNER", "SELF_HOSTED", null, true],
  ["owner", "OWNER", "SELF_HOSTED", null, true],
  ["extra", "READY", "SELF_HOSTED", { id: "owner" }, false],
  ["who", "READY", "SELF_HOSTED", { id: "owner" }, false],
  ["ready", "READY", "SELF_HOSTED", { id: "owner" }, false],
  ["company", "COMPANY", "MANAGED", { id: "owner" }, false],
  ["company", "IMPORT", "MANAGED", { id: "owner" }, false],
  ["start", "IMPORT", "MANAGED", { id: "owner" }, false],
  ["import", "IMPORT", "MANAGED", { id: "owner" }, false],
  ["review", "IMPORT", "MANAGED", { id: "owner" }, false],
  ["extra", "READY", "MANAGED", { id: "owner" }, false],
  ["who", "READY", "MANAGED", { id: "owner" }, false],
  ["ready", "READY", "MANAGED", { id: "owner" }, false],
] as const)(
  "opens %s at %s in %s for an authorized visitor",
  (page, setupStep, mode, me, holdsSetup) => {
    const result = requireSetupPage(page, {
      context: {
        me,
        holdsSetup,
        setupStep,
        setupFlow: flow(mode, !!me),
      },
      location: { href: "/setup" },
    });

    expect(result).toBeUndefined();
  },
);

it.each([
  ["ai", "IMPORT", "MANAGED", { id: "owner" }, false, "/setup/start"],
  ["company", "DONE", "SELF_HOSTED", { id: "owner" }, false, "/"],
  ["import", "DONE", "SELF_HOSTED", { id: "owner" }, false, "/"],
  ["import", "OWNER", "SELF_HOSTED", null, true, "/setup/time-off"],
  ["company", "READY", "SELF_HOSTED", { id: "owner" }, false, "/setup/time-off"],
] as const)(
  "sends a visitor opening %s at %s in %s to the current setup page",
  (page, setupStep, mode, me, holdsSetup, to) => {
    let caught: unknown;

    try {
      requireSetupPage(page, {
        context: {
          me,
          holdsSetup,
          setupStep,
          setupFlow: flow(mode, !!me),
        },
        location: { href: "/setup" },
      });
    } catch (error) {
      caught = error;
    }

    assert(isRedirect(caught));
    expect(caught.options).toMatchObject({ to, replace: true });
  },
);

it("returns the signed-in user when setup is done", () => {
  const me = { id: "owner" };

  const result = requireFinishedSetup({
    context: {
      me,
      holdsSetup: false,
      setupStep: "DONE",
      setupFlow: flow("SELF_HOSTED", true),
    },
    location: { href: "/people" },
  });

  expect(result).toBe(me);
});

it.each([
  ["COMPANY", "SELF_HOSTED", "/setup/company"],
  ["IMPORT", "SELF_HOSTED", "/setup/start"],
  ["READY", "SELF_HOSTED", "/setup/time-off"],
  ["IMPORT", "MANAGED", "/setup/start"],
  ["READY", "MANAGED", "/setup/time-off"],
] as const)(
  "sends a signed-in user at %s in %s to %s before entering the app",
  (setupStep, mode, to) => {
    let caught: unknown;

    try {
      requireFinishedSetup({
        context: {
          me: { id: "owner" },
          holdsSetup: false,
          setupStep,
          setupFlow: flow(mode, true),
        },
        location: { href: "/people" },
      });
    } catch (error) {
      caught = error;
    }

    assert(isRedirect(caught));
    expect(caught.options).toMatchObject({ to, replace: true });
  },
);

it.each([
  ["COMPANY", false],
  ["DONE", false],
  ["DONE", true],
] as const)("sends a signed-out user at %s to login with holder %s", (setupStep, holdsSetup) => {
  const href = "/people?search=alex";
  let caught: unknown;

  try {
    requireFinishedSetup({
      context: {
        me: null,
        holdsSetup,
        setupStep,
        setupFlow: flow("SELF_HOSTED", false),
      },
      location: { href },
    });
  } catch (error) {
    caught = error;
  }

  assert(isRedirect(caught));
  expect(caught.options).toMatchObject({
    to: "/login",
    search: { redirect: href },
    replace: true,
  });
});

it.each([
  [
    "company",
    "MANAGED",
    ["current", "later", "later", "later", "later", "later"],
    ["later", "later"],
  ],
  [
    "import",
    "MANAGED",
    ["done", "done", "current", "later", "later", "later"],
    ["current", "later"],
  ],
  [
    "review",
    "MANAGED",
    ["done", "done", "current", "later", "later", "later"],
    ["done", "current"],
  ],
  ["ready", "MANAGED", ["done", "done", "done", "done", "done", "current"], ["done", "done"]],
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
      mode === "SELF_HOSTED"
        ? ["company", "start", "ai", "people", "extra", "who", "owner"]
        : ["company", "start", "people", "extra", "who", "ready"],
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
      mode === "SELF_HOSTED"
        ? ["company", "start", "ai", "people", "extra", "who", "owner"]
        : ["company", "start", "people", "extra", "who", "ready"],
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
  [
    "SELF_HOSTED",
    "import",
    false,
    ["company", "start", "ai", "import", "review", "extra", "who", "owner"],
  ],
  ["MANAGED", "import", true, ["company", "start", "import", "review", "extra", "who", "ready"]],
  ["SELF_HOSTED", "fresh", false, ["company", "start", "extra", "owner"]],
  ["MANAGED", "fresh", true, ["company", "start", "extra", "ready"]],
] as const)("lists the %s %s setup pages in order", (mode, path, hasOwner, pages) => {
  expect(pageIds(flow(mode, hasOwner, path === "fresh"))).toEqual(pages);
});

/** The pages in order: each step's pages, or the step itself when it has none. */
function pageIds(setupFlow: SetupFlow): string[] {
  return stepViews("company", setupFlow).flatMap((step) =>
    step.pages.length ? step.pages.map((page) => page.id) : [step.id],
  );
}
