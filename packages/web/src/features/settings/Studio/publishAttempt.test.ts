import { describe, expect, it } from "vitest";

import { historyOutcome, publishSteps, shouldReload } from "./publishAttempt";
import {
  attempt,
  failedAttempt,
  now,
  publishedAttempt,
  refusedAttempt,
  type Attempt,
} from "./publishAttempt.testFixtures";

describe("publishSteps", () => {
  it("starts at backing up before the requested attempt arrives", () => {
    const steps = publishSteps(null, true);

    expect(steps).toEqual(["active", "pending", "pending"]);
  });

  it.each([
    ["backs up first", "RELEASE_REQUESTED", true, ["active", "pending", "pending"]],
    ["updates data after backup", "RELEASE_ACTIVATED", true, ["done", "active", "pending"]],
    ["shows the restart when offline", "RELEASE_ACTIVATED", false, ["done", "done", "active"]],
  ] as const)("%s", (_name, phase, reachable, expected) => {
    const publishing = attempt({ phase });

    const steps = publishSteps(publishing, reachable);

    expect(steps).toEqual(expected);
  });
});

describe("historyOutcome", () => {
  it.each([
    ["credits the owner", publishedAttempt, "Published by you"],
    ["records an automatic undo", failedAttempt, "Didn't publish, put back automatically"],
    ["records a refusal", refusedAttempt, "Didn't publish, nothing changed"],
    ["records the owner's undo", undoneAttempt, "Undone by you"],
  ] as const)("%s", (_name, givenAttempt, expected) => {
    const release = givenAttempt();

    const outcome = historyOutcome(release);

    expect(outcome).toBe(expected);
  });
});

describe("shouldReload", () => {
  it("reloads when the publish being watched completes", () => {
    const previous = attempt({ phase: "RELEASE_ACTIVATED" });
    const next = publishedAttempt();

    const reload = shouldReload(previous, next);

    expect(reload).toBe(true);
  });

  it("reloads when the undo being watched completes", () => {
    const next = undoneAttempt();
    const previous = attempt({
      ...publishedAttempt(),
      outcome: "PUBLISH_UNDO_IN_PROGRESS",
      revert: {
        requestedBy: "Avery Stone",
        requestedAt: now.toISOString(),
        refusal: null,
        revertedAt: null,
      },
    });

    const reload = shouldReload(previous, next);

    expect(reload).toBe(true);
  });

  it("keeps the page while an attempt is still publishing", () => {
    const previous = attempt();
    const next = attempt({ phase: "RELEASE_ACTIVATED" });

    const reload = shouldReload(previous, next);

    expect(reload).toBe(false);
  });

  it.each([
    ["the first read of a published result", () => null, publishedAttempt],
    ["a repeated read of a published result", publishedAttempt, publishedAttempt],
    ["a repeated read of an undone result", undoneAttempt, undoneAttempt],
    ["an automatic put-back", attempt, failedAttempt],
  ] as const)("keeps the page on %s", (_name, previousAttempt, nextAttempt) => {
    const previous = previousAttempt();
    const next = nextAttempt();

    const reload = shouldReload(previous, next);

    expect(reload).toBe(false);
  });
});

function undoneAttempt(): Attempt {
  return {
    ...publishedAttempt(),
    outcome: "PUBLISH_UNDONE",
    phase: "RELEASE_REVERTED",
    revert: {
      requestedBy: "Avery Stone",
      requestedAt: now.toISOString(),
      refusal: null,
      revertedAt: new Date(2026, 11, 10, 16, 35).toISOString(),
    },
  };
}
