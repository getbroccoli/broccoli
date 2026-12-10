import { expect, it } from "vitest";

import {
  isPendingRelease,
  isPendingRevert,
  isReadyRelease,
  isRevertedRelease,
  releaseFailureText,
  releaseReadinessAction,
  releaseStatusText,
  revertChangeLines,
  revertProgress,
  sandboxActions,
  selectReleaseAttempt,
  shouldPollReleaseStatus,
  watchReleaseAttempt,
} from "./sandboxText";

const packages = [
  { module: "acme.first", version: "1.0", digest: "first-digest" },
  { module: "acme.second", version: "1.0", digest: "second-digest" },
];
const build = { release: "1.0", releaseIdentity: "image-one", packages };
const time = "2026-12-07T12:00:00Z";
const attempt = {
  id: "original-release",
  phase: "RELEASED" as const,
  refusal: null,
  failure: null,
  failedMigration: null,
  requestedBy: "Owner",
  requestedAt: time,
  releasedAt: time,
  revert: null,
  approval: {
    id: "approval",
    sandboxName: "Example",
    approvedBy: "Owner",
    approvedByViewer: false,
    approvedAt: time,
    build,
  },
};

it("offers Start and Delete on a stopped or failed agent sandbox, and only Stop while it starts", () => {
  expect(sandboxActions("running")).toEqual(["open", "stop", "delete"]);
  expect(sandboxActions("starting")).toEqual(["stop", "delete"]);
  expect(sandboxActions("stopped")).toEqual(["start", "delete"]);
  expect(sandboxActions("failed")).toEqual(["start", "delete"]);
});

it("reloads only the active release with its exact live image and ordered packages", () => {
  const readback = { activeRelease: { id: attempt.id }, releaseAttempt: attempt, liveBuild: build };

  expect(isReadyRelease(readback, attempt)).toBe(true);
  expect(isReadyRelease({ ...readback, activeRelease: { id: "newer-release" } }, attempt)).toBe(
    false,
  );
  expect(
    isReadyRelease({ ...readback, liveBuild: { ...build, releaseIdentity: "image-two" } }, attempt),
  ).toBe(false);
  expect(
    isReadyRelease(
      { ...readback, liveBuild: { ...build, packages: [...packages].reverse() } },
      attempt,
    ),
  ).toBe(false);
});

it("recognises the acknowledged attempt and reports a later attempt as superseding it", () => {
  const submission = { attemptId: attempt.id, previousAttemptId: null };
  const later = { ...attempt, id: "replacement-release" };

  expect(selectReleaseAttempt(attempt, submission)).toEqual({ attempt, superseded: false });
  expect(selectReleaseAttempt(later, submission)).toEqual({ attempt: null, superseded: true });
});

it("reconciles an ambiguous release only when the observed attempt differs from the previous one", () => {
  const submission = { attemptId: null, previousAttemptId: attempt.id };
  const later = { ...attempt, id: "replacement-release" };

  expect(selectReleaseAttempt(attempt, submission)).toEqual({ attempt: null, superseded: false });
  expect(selectReleaseAttempt(later, submission)).toEqual({ attempt: later, superseded: false });
});

it("keeps checking a known pending release when discovery expires during a status outage", () => {
  const expired = { discovering: false, missing: true };
  expect(shouldPollReleaseStatus({ ...expired, knownPending: true })).toBe(true);
  expect(shouldPollReleaseStatus({ ...expired, knownPending: false })).toBe(false);
});

it("keeps an observer on its original pending attempt when the same approval is retried", () => {
  const pending = { ...attempt, phase: "RELEASE_REQUESTED" as const, releasedAt: null };
  const replacement = { ...attempt, id: "replacement-release" };

  expect(watchReleaseAttempt(pending, replacement)).toEqual({ attempt: null, superseded: true });
  expect(watchReleaseAttempt(pending, attempt)).toEqual({ attempt, superseded: false });
});

it("retries the readiness read after a committed release and reloads when the same attempt is live", () => {
  const data = { activeRelease: { id: attempt.id }, liveBuild: build };
  expect(
    releaseReadinessAction(attempt, { loading: false, error: new Error("offline"), data }),
  ).toBe("retry-readiness");
  expect(releaseReadinessAction(attempt, { loading: false, error: undefined, data })).toBe(
    "reload",
  );
});

it("stops watching a release once it has failed", () => {
  expect(isPendingRelease({ ...attempt, phase: "RELEASE_ACTIVATED" })).toBe(true);
  expect(isPendingRelease({ ...attempt, phase: "RELEASE_FAILED" })).toBe(false);
});

it("names the one migration a failed release could not apply", () => {
  const failed = {
    failure: "MIGRATION_FAILED" as const,
    failedMigration: { moduleId: "acme.second", migrations: ["0002_requests_unique"] },
  };

  expect(releaseFailureText(failed)).toBe(
    "The release failed: acme.second’s migration 0002_requests_unique could not be applied.",
  );
});

it("lists every pending migration without guessing which one failed", () => {
  const failed = {
    failure: "MIGRATION_FAILED" as const,
    failedMigration: { moduleId: "acme.second", migrations: ["0002_unique", "0003_notes"] },
  };

  expect(releaseFailureText(failed)).toBe(
    "The release failed: acme.second’s migrations 0002_unique, 0003_notes could not be applied.",
  );
});

it("reports a failed migration whose details were not recorded", () => {
  expect(releaseFailureText({ failure: "MIGRATION_FAILED", failedMigration: null })).toBe(
    "The release failed: a migration could not be applied.",
  );
});

it("reports a failure while live was starting without migration detail", () => {
  for (const failure of ["START_FAILED", "START_INTERRUPTED"] as const) {
    expect(releaseFailureText({ failure, failedMigration: null })).toBe(
      "The release failed while live was starting.",
    );
  }
});

it("names each changed record type with only its non-zero counts", () => {
  expect(
    revertChangeLines([
      { recordType: "employee", created: 1, updated: 2, deleted: 1, createdThenDeleted: 0 },
      { recordType: "time_off", created: 0, updated: 0, deleted: 0, createdThenDeleted: 3 },
    ]),
  ).toEqual(["People: 1 added, 2 changed, 1 deleted", "Time off: 3 added and deleted"]);
});

it("merges record types without their own label into other records", () => {
  expect(
    revertChangeLines([
      { recordType: "acme.request", created: 1, updated: 0, deleted: 0, createdThenDeleted: 0 },
      { recordType: "task", created: 2, updated: 1, deleted: 0, createdThenDeleted: 0 },
    ]),
  ).toEqual(["Other records: 3 added, 1 changed"]);
});

it("says when no changes were recorded and when they cannot be counted", () => {
  expect(revertChangeLines([])).toEqual(["No recorded changes found."]);
  expect(revertChangeLines(null)).toEqual([
    "Changes made since this release can’t be counted, so all of them will be lost.",
  ]);
});

it("reloads after a revert only when live runs exactly the previous build", () => {
  const previousBuild = { ...build, packages: packages.slice(0, 1) };
  const reverted = {
    ...attempt,
    phase: "RELEASE_REVERTED" as const,
    revert: { requestedAt: time, refusal: null, revertedAt: time },
  };
  const readback = {
    activeRelease: { id: "previous-release" },
    releaseAttempt: reverted,
    liveBuild: previousBuild,
  };

  expect(isRevertedRelease(readback, attempt.id, previousBuild)).toBe(true);
  expect(isRevertedRelease({ ...readback, liveBuild: build }, attempt.id, previousBuild)).toBe(
    false,
  );
  expect(
    isRevertedRelease(
      { ...readback, activeRelease: { id: attempt.id } },
      attempt.id,
      previousBuild,
    ),
  ).toBe(false);
  expect(
    isRevertedRelease(
      {
        ...readback,
        releaseAttempt: { ...reverted, revert: { ...reverted.revert, revertedAt: null } },
      },
      attempt.id,
      previousBuild,
    ),
  ).toBe(false);
});

it("keeps reverting while a confirmed revert whose response was lost may still appear, then gives up", () => {
  const watch = { releaseId: attempt.id, previousBuild: { ...build, packages: [] } };
  const unseen = { activeRelease: { id: attempt.id }, releaseAttempt: attempt, liveBuild: build };

  expect(revertProgress(unseen, watch, { discovering: true })).toBe("reverting");
  expect(revertProgress(unseen, watch, { discovering: false })).toBe("missing");
});

const pendingRevert = {
  ...attempt,
  revert: { requestedBy: "Owner", requestedAt: time, refusal: null, revertedAt: null },
};

it("shows a revert pending on the release as reverting, not as released", () => {
  expect(releaseStatusText(pendingRevert, build)).toBe(
    "Reverting live to the build from before this release.",
  );
});

it("follows a release only while its revert is pending", () => {
  expect(isPendingRevert(pendingRevert)).toBe(true);
  expect(isPendingRevert(attempt)).toBe(false);
  expect(
    isPendingRevert({
      ...pendingRevert,
      revert: { ...pendingRevert.revert, refusal: "IMAGE_CHANGED" as const },
    }),
  ).toBe(false);
  expect(
    isPendingRevert({
      ...pendingRevert,
      phase: "RELEASE_REVERTED" as const,
      revert: { ...pendingRevert.revert, revertedAt: time },
    }),
  ).toBe(false);
});
