import { expect, it } from "vitest";

import { isReadyRelease, slotHost } from "./sandboxText";

it("shows the wildcard and port of a run site", () => {
  expect(slotHost("https://*.pages.dev:8443")).toBe("*.pages.dev:8443");
});

it("shows the host and port of a local slot", () => {
  expect(slotHost("http://localhost:8081")).toBe("localhost:8081");
});

it("reloads only the active release with its exact live image and ordered packages", () => {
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
