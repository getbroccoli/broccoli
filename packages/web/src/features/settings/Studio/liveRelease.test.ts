import { describe, expect, it } from "vitest";

import { liveReleaseChanged } from "./liveRelease";

describe("liveReleaseChanged", () => {
  it("reports a release this tab did not start from", () => {
    const started = { id: "release-1", releasedAt: "2026-12-10T15:00:00.000Z" };
    const published = { id: "release-2", releasedAt: "2026-12-10T16:33:00.000Z" };

    const changed = liveReleaseChanged(started, published);

    expect(changed).toBe(true);
  });

  it("reports a release where the tab started without one", () => {
    const changed = liveReleaseChanged(null, {
      id: "release-1",
      releasedAt: "2026-12-10T16:33:00.000Z",
    });

    expect(changed).toBe(true);
  });

  it("reports an undo back to the release this tab started from", () => {
    const changed = liveReleaseChanged(
      { id: "release-2", releasedAt: "2026-12-10T16:33:00.000Z" },
      null,
    );

    expect(changed).toBe(true);
  });

  it("keeps the menu when the tab reads the same release again", () => {
    const release = { id: "release-1", releasedAt: "2026-12-10T15:00:00.000Z" };

    const changed = liveReleaseChanged(release, release);

    expect(changed).toBe(false);
  });
});
