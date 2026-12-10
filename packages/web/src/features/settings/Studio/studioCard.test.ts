import { describe, expect, it } from "vitest";

import type { StudioQuery } from "@/__generated__/graphql";

import { historyOutcome, publishSteps, shouldReload, studioCard } from "./studioCard";

describe("studioCard", () => {
  it("shows nothing to publish before the agent makes a preview", () => {
    const overview = studioOverview();

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "none",
      message: "Nothing to publish. When an agent finishes a version, it shows here.",
    });
  });

  it("shows nothing new when the preview matches live", () => {
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_SAME_AS_LIVE", module: null, version: null }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "none",
      message: "Nothing new. Ask your agent for a change.",
    });
  });

  it("offers only Try it while the agent is working on an unmarked preview", () => {
    const overview = studioOverview({
      preview: preview({ markedReady: false }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "working", tryIt: "enabled", publish: "hidden" });
  });

  it("uses the last preview activity when there is no ready time", () => {
    const overview = studioOverview({ preview: preview({ markedReady: false, readyAt: null }) });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ time: "16:02" });
  });

  it("offers Try it and Publish for the version the agent marked ready", () => {
    const overview = studioOverview({ preview: preview() });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "ready",
      version: "0.1.2",
      agentName: "Avery Stone",
      time: "today 16:20",
      tryIt: "enabled",
      publish: "enabled",
    });
  });

  it("offers Try it to restart a stopped preview", () => {
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_STOPPED", runId: null, readyAt: null }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "stopped", tryIt: "enabled", publish: "hidden" });
  });

  it("disables Publish while the preview is starting", () => {
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_STARTING", readyAt: null }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "starting",
      publish: "disabled",
      publishNote: "Starting the preview…",
    });
  });

  it("disables both actions while the preview catches up with live", () => {
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_CATCHING_UP_WITH_LIVE", readyAt: null }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "catchingUp",
      tryIt: "disabled",
      publish: "disabled",
    });
  });

  it("hides both actions when the preview stops working", () => {
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_RUN_FAILED", runId: null, readyAt: null }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "failed", tryIt: "hidden", publish: "hidden" });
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
    const overview = studioOverview({
      lastPublishAttempt: failedAttempt(),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "didntPublish", version: "0.1.2", time: "16:31" });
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

  it("replaces Publish with the auto-publish line", () => {
    const overview = studioOverview({ preview: preview(), autoPublish: true });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "ready",
      publish: "hidden",
      publishNote: "publishes by itself when ready",
    });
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

describe("publishSteps", () => {
  it("starts with the backup step when publishing is requested", () => {
    const requested = attempt();

    const steps = publishSteps(requested, true);

    expect(steps).toEqual(["active", "pending", "pending"]);
  });

  it("marks the backup done when the data update starts", () => {
    const activated = attempt({ phase: "RELEASE_ACTIVATED" });

    const steps = publishSteps(activated, true);

    expect(steps).toEqual(["done", "active", "pending"]);
  });

  it("shows the restart step when the API goes away during publishing", () => {
    const activated = attempt({ phase: "RELEASE_ACTIVATED" });

    const steps = publishSteps(activated, false);

    expect(steps).toEqual(["done", "done", "active"]);
  });
});

describe("historyOutcome", () => {
  it("credits the owner for a version they published", () => {
    const published = publishedAttempt();

    const outcome = historyOutcome(published);

    expect(outcome).toBe("Published by you");
  });

  it("credits the named agent when it publishes for the owner", () => {
    const published = {
      ...publishedAttempt(),
      requestedBy: "Morgan Reed",
      requestedByAgent: true,
      requestedByViewer: false,
    };

    const outcome = historyOutcome(published);

    expect(outcome).toBe("Published by Morgan Reed's agent");
  });

  it("records when Broccoli puts live back automatically", () => {
    const failed = failedAttempt();

    const outcome = historyOutcome(failed);

    expect(outcome).toBe("Didn't publish, put back automatically");
  });

  it("records when a refusal leaves live as it was", () => {
    const refused = refusedAttempt();

    const outcome = historyOutcome(refused);

    expect(outcome).toBe("Didn't publish, nothing changed");
  });

  it("records when the owner undoes a published version", () => {
    const undone = undoneAttempt();

    const outcome = historyOutcome(undone);

    expect(outcome).toBe("Undone by you");
  });
});

describe("shouldReload", () => {
  it("reloads when the publish being watched completes", () => {
    const previous = attempt({ phase: "RELEASE_ACTIVATED" });
    const next = publishedAttempt();

    const reload = shouldReload(previous, next);

    expect(reload).toBe(true);
  });

  it("keeps the page while an attempt is still publishing", () => {
    const previous = attempt();
    const next = attempt({ phase: "RELEASE_ACTIVATED" });

    const reload = shouldReload(previous, next);

    expect(reload).toBe(false);
  });

  it("keeps the failure on the page after live was put back automatically", () => {
    const previous = attempt({ phase: "RELEASE_ACTIVATED" });
    const next = failedAttempt();

    const reload = shouldReload(previous, next);

    expect(reload).toBe(false);
  });

  it("keeps the same page after another read of the published result", () => {
    const previous = publishedAttempt();
    const next = publishedAttempt();

    const reload = shouldReload(previous, next);

    expect(reload).toBe(false);
  });

  it("keeps the same page when opening Studio on an already published result", () => {
    const next = publishedAttempt();

    const reload = shouldReload(null, next);

    expect(reload).toBe(false);
  });

  it("reloads when the undo being watched completes", () => {
    const next = undoneAttempt();
    const previous = attempt({
      phase: "RELEASED",
      outcome: "PUBLISH_UNDO_IN_PROGRESS",
      releasedAt: publishedAttempt().releasedAt,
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

  it("keeps the same page after another read of the undone result", () => {
    const previous = undoneAttempt();
    const next = undoneAttempt();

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
    autoPublish: false,
    activeRelease: null,
    releaseRefusal: null,
    ...overrides,
  };
}

function preview(overrides: Partial<Preview> = {}): Preview {
  return {
    id: "preview",
    sandbox: {
      id: "preview",
      lastUsedAt: new Date(2026, 11, 10, 16, 2).toISOString(),
    },
    agentOfName: "Avery Stone",
    runId: "run",
    buildDigest: digest,
    module: "acme.expenses",
    version: "0.1.2",
    markedReady: true,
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
    requestedByAgent: false,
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
