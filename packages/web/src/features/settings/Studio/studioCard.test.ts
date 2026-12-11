import { describe, expect, it } from "vitest";

import type { StartingData, StudioQuery } from "@/__generated__/graphql";

import {
  historyOutcome,
  liveReleaseChanged,
  noteLines,
  publishSteps,
  shouldReload,
  studioCard,
} from "./studioCard";

describe("studioCard", () => {
  it("shows nothing to publish before the agent makes a preview", () => {
    const overview = studioOverview();

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "none",
      message: "Ask it for your first change",
    });
  });

  it("shows nothing new when the preview matches live", () => {
    const sameAsLive = preview({ state: "PREVIEW_SAME_AS_LIVE", module: null, version: null });
    const overview = studioOverview({ preview: sameAsLive });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "none",
      message: "Ask it for the next change",
    });
  });

  it("offers only Open preview while the agent is working on an unmarked preview", () => {
    const overview = studioOverview({ preview: preview({ markedReady: false }) });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "working", openPreview: "enabled", publish: "hidden" });
  });

  it("uses the last preview activity when there is no ready time", () => {
    const overview = studioOverview({ preview: preview({ markedReady: false, readyAt: null }) });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ time: "16:02" });
  });

  it("offers Open preview and Publish for the version the agent marked ready", () => {
    const overview = studioOverview({ preview: preview() });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "ready",
      version: "0.1.2",
      agentName: "Avery Stone",
      time: "today 16:20",
      openPreview: "enabled",
      publish: "enabled",
    });
  });

  it("says the ready preview holds a copy of the owner's real data", () => {
    const overview = studioOverview({ preview: preview({}, "FULL_SNAPSHOT") });
    expect(studioCard(overview, now).dataText).toBe(
      "The preview uses a copy of your company’s data. Your team sees nothing until you publish.",
    );
  });

  it("offers Open preview to restart a stopped preview", () => {
    const stopped = preview({ state: "PREVIEW_STOPPED", runId: null, readyAt: null });
    const overview = studioOverview({ preview: stopped });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "stopped", openPreview: "enabled", publish: "hidden" });
  });

  it("disables Publish while the preview is starting", () => {
    const starting = preview({ state: "PREVIEW_STARTING", readyAt: null });
    const overview = studioOverview({ preview: starting });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "starting", publish: "disabled" });
  });

  it("disables both actions while the preview catches up with live", () => {
    const catchingUp = preview({ state: "PREVIEW_CATCHING_UP_WITH_LIVE", readyAt: null });
    const overview = studioOverview({ preview: catchingUp });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "catchingUp",
      openPreview: "disabled",
      publish: "disabled",
    });
  });

  it("hides both actions when the preview stops working", () => {
    const failed = preview({ state: "PREVIEW_RUN_FAILED", runId: null, readyAt: null });
    const overview = studioOverview({ preview: failed });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "failed", openPreview: "hidden", publish: "hidden" });
  });

  it("shows the version being published when a newer preview is ready", () => {
    const overview = studioOverview({
      preview: preview({ version: "0.1.3", buildDigest: "new-preview-digest" }),
      lastPublishAttempt: attempt(),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "publishing", version: "0.1.2" });
  });

  it("shows the version that reached live", () => {
    const overview = studioOverview({ lastPublishAttempt: publishedAttempt() });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "published", version: "0.1.2" });
  });

  it("uses the time publishing started when live was put back after a failure", () => {
    const overview = studioOverview({ lastPublishAttempt: failedAttempt() });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "failedAndPutBack", version: "0.1.2", time: "16:31" });
  });

  it("uses the startup refusal to explain why nothing changed", () => {
    const overview = studioOverview({ lastPublishAttempt: refusedAttempt() });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "refused",
      message: "Not enough space to back up live’s database.",
    });
  });

  it("disables Publish with the refusal line even when a preview is ready", () => {
    const releaseRefusal = "Publishing needs backups. Ask whoever runs your Broccoli.";
    const overview = studioOverview({ preview: preview(), releaseRefusal });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "ready", publish: "disabled", publishNote: releaseRefusal });
  });

  it("returns to the preview after the owner dismisses the Published card", () => {
    const published = publishedAttempt();
    const overview = studioOverview({ preview: preview(), lastPublishAttempt: published });

    const card = studioCard(overview, now, published.id);

    expect(card).toMatchObject({ kind: "ready" });
  });

  it("returns to the preview after the owner dismisses the failure card", () => {
    const failed = failedAttempt();
    const overview = studioOverview({ preview: preview(), lastPublishAttempt: failed });

    const card = studioCard(overview, now, failed.id);

    expect(card).toMatchObject({ kind: "ready" });
  });

  it("shows a newer result when the owner dismissed an earlier attempt", () => {
    const overview = studioOverview({
      lastPublishAttempt: { ...publishedAttempt(), id: "attempt-2" },
    });

    const card = studioCard(overview, now, "attempt-1");

    expect(card).toMatchObject({ kind: "published" });
  });
});

describe("noteLines", () => {
  it("drops leading list markers and blank lines", () => {
    const lines = noteLines("- Adds X\n\n* Adds Y\n• Adds Z");

    expect(lines).toEqual(["Adds X", "Adds Y", "Adds Z"]);
  });

  it("keeps a minus sign that starts the text", () => {
    const lines = noteLines("-5% variance is now flagged");

    expect(lines).toEqual(["-5% variance is now flagged"]);
  });
});

describe("publishSteps", () => {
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

type Overview = NonNullable<StudioQuery["sandboxes"]>;
type Preview = NonNullable<Overview["preview"]>;
type Attempt = NonNullable<Overview["lastPublishAttempt"]>;

const now = new Date(2026, 11, 10, 16, 34);
const digest = "sha256:" + "a".repeat(64);

function studioOverview(overrides: Partial<Overview> = {}): Overview {
  return {
    preview: null,
    lastPublishAttempt: null,
    publishAttempts: {
      edges: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    },
    activeRelease: null,
    releaseRefusal: null,
    ...overrides,
  };
}

function preview(overrides: Partial<Preview> = {}, data: StartingData = "DEMO_DATA"): Preview {
  return {
    id: "preview",
    sandbox: {
      id: "preview",
      lastUsedAt: new Date(2026, 11, 10, 16, 2).toISOString(),
      startingData: data,
    },
    agentOfName: "Avery Stone",
    runId: "run",
    buildDigest: digest,
    module: "acme.expenses",
    version: "0.1.2",
    markedReady: true,
    note: null,
    state: "PREVIEW_READY_TO_PUBLISH",
    readyAt: new Date(2026, 11, 10, 16, 20).toISOString(),
    ...overrides,
  };
}

function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: "attempt-1",
    module: "acme.expenses",
    version: "0.1.2",
    outcome: "PUBLISH_IN_PROGRESS",
    phase: "RELEASE_REQUESTED",
    refusal: null,
    failure: null,
    failedMigration: null,
    requestedBy: "Avery Stone",
    requestedByViewer: true,
    requestedAt: new Date(2026, 11, 10, 16, 31).toISOString(),
    releasedAt: null,
    revert: null,
    ...overrides,
  };
}

function publishedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISHED",
    phase: "RELEASED",
    releasedAt: new Date(2026, 11, 10, 16, 33).toISOString(),
  });
}

function failedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISH_FAILED_AND_PUT_BACK",
    phase: "RELEASE_FAILED",
    failure: "START_FAILED",
  });
}

function refusedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISH_REFUSED_NOTHING_CHANGED",
    phase: "RELEASE_REFUSED",
    refusal: "BACKUP_SPACE",
  });
}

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
