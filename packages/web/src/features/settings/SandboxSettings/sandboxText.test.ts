import { expect, it } from "vitest";

import {
  isPendingRevert,
  isRevertedRelease,
  revertChangeLines,
  revertProgress,
  sandboxActions,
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
  sandbox: { id: "sandbox", name: "Example" },
  build,
  module: "acme.first",
  version: "1.0",
  outcome: "PUBLISHED" as const,
};

it("offers Start and Delete on a stopped or failed agent sandbox, and only Stop while it starts", () => {
  expect(sandboxActions("running")).toEqual(["open", "stop", "delete"]);
  expect(sandboxActions("starting")).toEqual(["stop", "delete"]);
  expect(sandboxActions("stopped")).toEqual(["start", "delete"]);
  expect(sandboxActions("failed")).toEqual(["start", "delete"]);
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
    lastPublishAttempt: reverted,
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
        lastPublishAttempt: { ...reverted, revert: { ...reverted.revert, revertedAt: null } },
      },
      attempt.id,
      previousBuild,
    ),
  ).toBe(false);
});

it("keeps reverting while a confirmed revert whose response was lost may still appear, then gives up", () => {
  const watch = { releaseId: attempt.id, previousBuild: { ...build, packages: [] } };
  const unseen = {
    activeRelease: { id: attempt.id },
    lastPublishAttempt: attempt,
    liveBuild: build,
  };

  expect(revertProgress(unseen, watch, { discovering: true })).toBe("reverting");
  expect(revertProgress(unseen, watch, { discovering: false })).toBe("missing");
});

const pendingRevert = {
  ...attempt,
  revert: { requestedBy: "Owner", requestedAt: time, refusal: null, revertedAt: null },
};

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
