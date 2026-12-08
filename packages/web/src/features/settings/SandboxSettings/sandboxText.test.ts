import { expect, it } from "vitest";

import {
  isPendingRelease,
  isReadyRelease,
  releaseFailureText,
  releaseReadinessAction,
  selectReleaseAttempt,
  shouldPollReleaseStatus,
  slotHost,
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
  approval: {
    id: "approval",
    sandboxName: "Example",
    approvedBy: "Owner",
    approvedAt: time,
    build,
  },
};

it("shows the wildcard and port of a run site", () => {
  expect(slotHost("https://*.pages.dev:8443")).toBe("*.pages.dev:8443");
});

it("shows the host and port of a local slot", () => {
  expect(slotHost("http://localhost:8081")).toBe("localhost:8081");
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
