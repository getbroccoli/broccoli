import { isRedirect } from "@tanstack/react-router";
import { assert, expect, it } from "vitest";

import { flow } from "./setupFlowFixture";
import {
  nextPage,
  previousPage,
  requireFinishedSetup,
  requireSetupPage,
  setupStepPage,
} from "./setupSteps";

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
  ["extra", "SELF_HOSTED", "/setup/import/review"],
  ["who", "SELF_HOSTED", "/setup/time-off"],
  ["owner", "SELF_HOSTED", "/setup/who"],
  ["company", "MANAGED", undefined],
  ["start", "MANAGED", "/setup/company"],
  ["ai", "MANAGED", "/setup/start"],
  ["import", "MANAGED", "/setup/ai"],
  ["review", "MANAGED", "/setup/import"],
  ["extra", "MANAGED", "/setup/import/review"],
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
  ["start", "MANAGED", "/setup/ai"],
  ["ai", "MANAGED", "/setup/import"],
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

it.each([
  ["start", "SELF_HOSTED", "/setup/ai", true],
  ["start", "SELF_HOSTED", "/setup/ai", false],
  ["ai", "SELF_HOSTED", "/setup", true],
  ["ai", "SELF_HOSTED", "/setup", false],
  ["start", "MANAGED", "/setup/ai", true],
  ["start", "MANAGED", "/setup/ai", false],
  ["ai", "MANAGED", "/setup/ready", true],
  ["ai", "MANAGED", "/setup/ready", false],
] as const)(
  "continues from %s on the fresh path in %s to %s",
  (page, mode, destination, withModulePage) => {
    expect(nextPage(page, flow(mode, mode === "MANAGED", true, false, withModulePage))).toBe(
      destination,
    );
  },
);

it.each([
  ["OWNER", "SELF_HOSTED"],
  ["READY", "MANAGED"],
] as const)("enters %s on the fresh path in %s through Setup AI", (step, mode) => {
  expect(setupStepPage(step, flow(mode, mode === "MANAGED", true))).toBe("/setup/ai");
});

it.each([
  [true, "/setup/ready"],
  [false, "/setup/import"],
])("leaves Setup AI out of a sandbox, which has no AI (fresh: %s)", (fresh, destination) => {
  expect(nextPage("start", flow("SANDBOX", true, fresh))).toBe(destination);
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
  ["/all-items?view=open-items&q=issue+12#section", "/all-items?view=open-items#section"],
  ["/all-items?q=issue+12&after=cursor", "/all-items"],
] as const)("strips record-list search from the setup login return URL %s", (href, redirect) => {
  let caught: unknown;

  try {
    requireSetupPage("company", {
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
    search: { redirect },
    replace: true,
  });
});

it("keeps q in the import review setup login return URL", () => {
  const href = "/setup/import/review?q=Avery";
  let caught: unknown;

  try {
    requireSetupPage("review", {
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
  ["ai", "IMPORT", "MANAGED", { id: "owner" }, false],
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
  ["/all-items?view=open-items&q=issue+12#section", "/all-items?view=open-items#section"],
  ["/all-items?q=issue+12&after=cursor", "/all-items"],
] as const)("strips record-list search from the app login return URL %s", (href, redirect) => {
  let caught: unknown;

  try {
    requireFinishedSetup({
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
    search: { redirect },
    replace: true,
  });
});

it.each(["/people?q=Priya&after=cursor#x", "/documents?q=urgent", "/people?search=alex"])(
  "keeps q in the app login return URL %s",
  (href) => {
    let caught: unknown;

    try {
      requireFinishedSetup({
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
  },
);
