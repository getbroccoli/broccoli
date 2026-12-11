import { assert, expect, it } from "vitest";
import { createSandboxReviewState, type ReviewRun } from "./sandboxReviewState";

const run: ReviewRun = {
  slot: "AGENT",
  sandboxId: "sandbox-a",
  runId: "run-a",
  credentialHash: "generation-a",
};
const start = Date.parse("2026-01-01T10:00:00Z");
const minute = 60_000;
const candidate = {
  run,
  ownerId: "owner",
  sessionId: "session-a",
  sessionExpiresAt: new Date(start + 180 * minute),
  mode: "CANDIDATE" as const,
  origin: "https://run-a.example.com",
};

it("opens a candidate as the owner and completes its handoff once", () => {
  const { state, review, handoff } = openReview();
  expect(review).toMatchObject({
    run,
    ownerId: candidate.ownerId,
    sessionId: candidate.sessionId,
    mode: candidate.mode,
    origin: candidate.origin,
    expiresAt: new Date(start + 120 * minute),
  });
  expect(state.findForSession(run, candidate.sessionId)).toEqual(review);
  expect(state.findReview(run, review.id)).toEqual(review);

  const choice = { kind: "HANDOFF" as const, handoff };
  const operation = state.begin(run, choice);
  assert(operation);
  expect(operation).toMatchObject({ kind: "OPEN", targetUserId: candidate.ownerId, review });
  expect(state.complete(run, operation.id)).toEqual(operation);
  expect(state.complete(run, operation.id)).toBeNull();
  expect(state.begin(run, choice)).toBeNull();
});

it("switches only to the last confirmed candidate target in the bound review", () => {
  const { state, review, handoff, advance } = openReview();
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));
  const view = state.viewFor(run, review.id);
  assert(view);
  const previous = state.confirm(run, review.id, "employee", view.revision);
  const current = state.confirm(run, review.id, "manager", view.revision);
  assert(previous && current);

  expect(
    state.begin(run, { kind: "HANDOFF", handoff: previous, boundReviewId: review.id }),
  ).toBeNull();
  const choice = { kind: "HANDOFF" as const, handoff: current };
  expect(state.begin(run, choice)).toBeNull();
  expect(state.begin(run, { ...choice, boundReviewId: "other-review" })).toBeNull();
  const operation = state.begin(run, { ...choice, boundReviewId: review.id });
  assert(operation);
  expect(operation).toMatchObject({ kind: "SWITCH", targetUserId: "manager", review });
  advance(minute);
  expect(state.complete(run, operation.id)).toEqual(operation);
  expect(state.complete(run, operation.id)).toBeNull();
  expect(state.findCompleted({ ...run, runId: "run-b" }, operation.id)).toBeNull();
  expect(state.findCompleted({ ...run, credentialHash: "generation-b" }, operation.id)).toBeNull();
  advance(minute - 1);
  expect(state.findCompleted(run, operation.id)).toEqual(operation);
  advance(1);
  expect(state.findCompleted(run, operation.id)).toBeNull();
});

it("issues no candidate handoff when the owner selects their current identity after Open", () => {
  const { state, review, handoff } = openReview();
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));

  const view = state.viewFor(run, review.id);
  assert(view);
  expect(state.confirm(run, review.id, review.ownerId, view.revision)).toBeNull();
  expect(state.viewFor(run, review.id)?.subject).toBe(review.ownerId);
});

it("requires a fresh candidate view after a completed switch", () => {
  const { state, review, handoff } = openReview();
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));
  const ownerView = state.viewFor(run, review.id);
  assert(ownerView);
  expect(ownerView.subject).toBe(review.ownerId);
  expect(ownerView.revision).not.toBe(review.id);
  const confirmed = state.confirm(run, review.id, "manager", ownerView.revision);
  assert(confirmed);
  const switched = state.begin(run, {
    kind: "HANDOFF",
    handoff: confirmed,
    boundReviewId: review.id,
  });
  assert(switched && state.complete(run, switched.id));

  const managerView = state.viewFor(run, review.id);
  assert(managerView);
  expect(managerView.subject).toBe("manager");
  expect(state.confirm(run, review.id, review.ownerId, ownerView.revision)).toBeNull();
  expect(state.confirm(run, review.id, review.ownerId, managerView.revision)).not.toBeNull();
});

it("accepts a second demo choice only after the first switch completes", () => {
  const { state, review, handoff } = openReview("DEMO");
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));
  const first = { kind: "DEMO" as const, reviewId: review.id, targetUserId: "manager" };
  const second = { ...first, targetUserId: "employee" };

  const operation = state.begin(run, first);
  assert(operation);
  expect(state.begin(run, second)).toBeNull();
  expect(state.complete(run, operation.id)?.targetUserId).toBe(first.targetUserId);
  expect(state.begin(run, second)?.targetUserId).toBe(second.targetUserId);
});

it("carries the confirmed return path into the switch exchange", () => {
  const { state, review, handoff } = openReview();
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));
  const view = state.viewFor(run, review.id);
  assert(view);
  const confirmed = state.confirm(run, review.id, "manager", view.revision, "/projects/123");
  assert(confirmed);

  const operation = state.begin(run, {
    kind: "HANDOFF",
    handoff: confirmed,
    boundReviewId: review.id,
  });
  assert(operation);
  expect(operation.returnPath).toBe("/projects/123");
});

it("carries the preview's landing path into the open exchange", () => {
  const state = createSandboxReviewState(() => new Date(start));
  const opened = state.open(candidate, "/projects/new");
  assert(opened);

  const operation = state.begin(run, { kind: "HANDOFF", handoff: opened.handoff });

  assert(operation);
  expect(operation).toMatchObject({ kind: "OPEN", returnPath: "/projects/new" });
});

it("discarding a demo switch preserves the current view and allows another choice", () => {
  const { state, review, handoff } = openReview("DEMO");
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));
  const view = state.viewFor(run, review.id);
  assert(view);
  expect(view.subject).toBe(review.ownerId);
  const choice = { kind: "DEMO" as const, reviewId: review.id, targetUserId: "manager" };
  const pending = state.begin(run, choice);
  assert(pending);

  state.discard(run, pending.id);
  expect(state.viewFor(run, review.id)).toEqual(view);
  expect(state.complete(run, pending.id)).toBeNull();
  expect(state.findCompleted(run, pending.id)).toBeNull();
  expect(state.begin(run, { ...choice, targetUserId: "employee" })?.targetUserId).toBe("employee");
});

it.each(["CANDIDATE", "DEMO"] as const)("limits inline selection by build mode (%s)", (mode) => {
  const { state, review, handoff } = openReview(mode);
  const opened = state.begin(run, { kind: "HANDOFF", handoff });
  assert(opened && state.complete(run, opened.id));

  const operation = state.begin(run, {
    kind: "DEMO",
    reviewId: review.id,
    targetUserId: "manager",
  });
  if (mode === "CANDIDATE") expect(operation).toBeNull();
  else expect(operation).toMatchObject({ kind: "SWITCH", targetUserId: "manager", review });
});

it.each([
  { ...run, sandboxId: "sandbox-b" },
  { ...run, runId: "run-b" },
  { ...run, credentialHash: "generation-b" },
])("requires the exact run for lookup, handoff and completion (%j)", (other) => {
  const { state, review, handoff } = openReview();
  expect(state.findForSession(other, candidate.sessionId)).toBeNull();
  expect(state.findReview(other, review.id)).toBeNull();
  expect(state.begin(other, { kind: "HANDOFF", handoff })).toBeNull();

  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(operation);
  expect(state.complete(other, operation.id)).toBeNull();
  expect(state.complete(run, operation.id)).toEqual(operation);
});

it("a new Open supersedes only the same live session's review", () => {
  const { state, review, handoff } = openReview();
  const other = state.open({ ...candidate, sessionId: "session-b" });
  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(other && operation);
  const replacement = state.open(candidate);
  assert(replacement);

  expect(state.findReview(run, review.id)).toBeNull();
  expect(state.complete(run, operation.id)).toBeNull();
  expect(state.findForSession(run, candidate.sessionId)).toEqual(replacement.review);
  expect(state.findForSession(run, "session-b")).toEqual(other.review);
});

it("revoking a run retires its review and unfinished operation", () => {
  const { state, review, handoff } = openReview();
  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(operation);

  state.revokeRun(run.runId);
  expect(state.findReview(run, review.id)).toBeNull();
  expect(state.complete(run, operation.id)).toBeNull();
});

it("an unclaimed Open handoff expires after two minutes", () => {
  const { state, handoff, advance } = openReview();
  advance(2 * minute);
  expect(state.begin(run, { kind: "HANDOFF", handoff })).toBeNull();
});

it("claiming a handoff keeps its original completion deadline", () => {
  const { state, handoff, advance } = openReview();
  advance(minute);
  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(operation);

  advance(minute);
  expect(state.complete(run, operation.id)).toBeNull();
});

it("the original live session expiry ends the review and unfinished operation", () => {
  const { state, review, handoff, advance } = openReview("CANDIDATE", new Date(start + minute));
  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(operation);
  expect(review.expiresAt).toEqual(new Date(start + minute));

  advance(minute);
  expect(state.findForSession(run, candidate.sessionId)).toBeNull();
  expect(state.complete(run, operation.id)).toBeNull();
});

it("counts active and pending reviews toward the run limit and frees expired places", () => {
  const { state, handoff, advance } = openReview("CANDIDATE", new Date(start + minute));
  const operation = state.begin(run, { kind: "HANDOFF", handoff });
  assert(operation && state.complete(run, operation.id));
  for (let i = 1; i < 64; i++) {
    assert(state.open({ ...candidate, sessionId: `pending-${i}` }));
  }

  const next = { ...candidate, sessionId: "next-session" };
  expect(state.open(next)).toBeNull();
  advance(minute);
  expect(state.open(next)).not.toBeNull();
  expect(state.open({ ...candidate, sessionId: "one-more" })).toBeNull();
});

function openReview(
  mode: "CANDIDATE" | "DEMO" = "CANDIDATE",
  sessionExpiresAt = candidate.sessionExpiresAt,
) {
  let now = start;
  const state = createSandboxReviewState(() => new Date(now));
  const opened = state.open({ ...candidate, mode, sessionExpiresAt });
  assert(opened);
  return {
    state,
    ...opened,
    advance: (milliseconds: number) => {
      now += milliseconds;
    },
  };
}
