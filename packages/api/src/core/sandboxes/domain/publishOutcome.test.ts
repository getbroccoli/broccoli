import { expect, test } from "vitest";

import { publishOutcomeOf } from "./publishOutcome";
import type { ReleaseRevert } from "./releaseRevert";

const pendingUndo: ReleaseRevert = {
  requestedBy: "avery-stone",
  requestedAt: "2026-12-10T12:00:00Z",
  evidence: "1",
  refusal: null,
  revertedAt: null,
};

test.for([
  ["RELEASE_REQUESTED", "PUBLISH_IN_PROGRESS"],
  ["RELEASE_ACTIVATED", "PUBLISH_IN_PROGRESS"],
  ["RELEASED", "PUBLISHED"],
  ["RELEASE_REVERTED", "PUBLISH_UNDONE"],
  ["RELEASE_FAILED", "PUBLISH_FAILED_AND_PUT_BACK"],
  ["RELEASE_REFUSED", "PUBLISH_REFUSED_NOTHING_CHANGED"],
] as const)("reads %s as %s", ([phase, outcome]) => {
  expect(publishOutcomeOf({ phase, revert: null })).toBe(outcome);
});

test("shows an undo in progress while live still runs the published version", () => {
  expect(publishOutcomeOf({ phase: "RELEASED", revert: pendingUndo })).toBe(
    "PUBLISH_UNDO_IN_PROGRESS",
  );
});

test("keeps the published outcome when undo is refused", () => {
  expect(
    publishOutcomeOf({
      phase: "RELEASED",
      revert: { ...pendingUndo, refusal: "CHANGED_AFTER_CONFIRMATION" },
    }),
  ).toBe("PUBLISHED");
});
