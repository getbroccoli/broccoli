import type { StartingData, StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { describe, expect, it } from "vitest";

import { studioCard } from "./studioCard";
import {
  attempt,
  failedAttempt,
  now,
  publishedAttempt,
  refusedAttempt,
} from "./publishAttempt.testFixtures";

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

  it("hides both actions while the agent is working on an unmarked preview", () => {
    const overview = studioOverview({ preview: preview({ markedReady: false }) });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "working", openPreview: "hidden", publish: "hidden" });
  });

  it("shows the agent working on an unmarked preview that still matches live", () => {
    const sameAsLive = preview({
      state: "PREVIEW_SAME_AS_LIVE",
      module: null,
      version: null,
      markedReady: false,
    });
    const overview = studioOverview({ preview: sameAsLive });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "working", openPreview: "hidden", publish: "hidden" });
  });

  it("shows nothing new when Broccoli or the owner restarted an unmarked preview that matches live", () => {
    const restarted = preview({
      state: "PREVIEW_SAME_AS_LIVE",
      module: null,
      version: null,
      markedReady: false,
      startedByAgent: false,
    });
    const overview = studioOverview({ preview: restarted });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "none",
      message: "Ask it for the next change",
    });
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

  it("uses the module's live version for the ready preview's note", () => {
    const overview = studioOverview({
      preview: preview({ liveVersion: "0.1.1", note: "Adds expense approvals" }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "ready", noteSince: "0.1.1" });
  });

  it("has no earlier version for the ready preview's note when the module is new", () => {
    const overview = studioOverview({
      preview: preview({ liveVersion: null, note: "Adds expense approvals" }),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "ready", noteSince: null });
  });

  it.each([
    ["KEPT_DATABASE", "studio.card.keptData"],
    ["FRESH_DATABASE_AFTER_CHANGED_MIGRATION", "studio.card.dataResetAfterChangedMigration"],
    ["FRESH_DATABASE", null],
  ] as const)("shows the ready preview's data note for %s", (startingDatabase, message) => {
    const overview = studioOverview({ preview: preview({ startingDatabase }) });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "ready", dataNote: message === null ? null : t(message) });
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

  it("shows publishing before the requested attempt arrives", () => {
    const overview = studioOverview({ preview: preview() });

    const card = studioCard(overview, now, null, true);

    expect(card).toMatchObject({ kind: "publishing", version: "0.1.2" });
  });

  it("keeps the agent's summary on the live card while the preview matches live", () => {
    const note = "Adds expense approvals";
    const overview = studioOverview({
      preview: preview({ state: "PREVIEW_SAME_AS_LIVE", module: null, version: null }),
      lastPublishAttempt: { ...publishedAttempt(), note },
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "published",
      name: "Expenses",
      version: "0.1.2",
      note,
      time: "today 16:33",
      openPreview: "hidden",
      publish: "hidden",
    });
  });

  it("shows the published summary when there is no preview", () => {
    const note = "Adds expense approvals";
    const overview = studioOverview({ lastPublishAttempt: { ...publishedAttempt(), note } });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "published",
      name: "Expenses",
      version: "0.1.2",
      note,
      time: "today 16:33",
      openPreview: "hidden",
      publish: "hidden",
    });
  });

  it("names the version the published one replaced", () => {
    const live = publishedAttempt();
    const earlier = { ...publishedAttempt(), id: "earlier", version: "0.1.1" };
    const overview = studioOverview({
      lastPublishAttempt: live,
      publishAttempts: {
        edges: [{ node: live }, { node: earlier }],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "published", version: "0.1.2", noteSince: "0.1.1" });
  });

  it("shows the next ready preview after publishing", () => {
    const overview = studioOverview({
      preview: preview({ version: "0.1.3" }),
      lastPublishAttempt: publishedAttempt(),
    });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({ kind: "ready", version: "0.1.3" });
  });

  it.each([
    ["PREVIEW_READY_TO_PUBLISH", true, "ready"],
    ["PREVIEW_READY_TO_PUBLISH", false, "working"],
    ["PREVIEW_STARTING", true, "published"],
    ["PREVIEW_CATCHING_UP_WITH_LIVE", true, "published"],
  ] as const)(
    "after publishing, a %s preview of several modules marked ready %s shows the %s card",
    (state, markedReady, kind) => {
      const overview = studioOverview({
        preview: preview({ state, module: null, version: null, markedReady }),
        lastPublishAttempt: publishedAttempt(),
      });

      const card = studioCard(overview, now);

      expect(card.kind).toBe(kind);
    },
  );

  it.each([
    ["PREVIEW_STARTING", null],
    ["PREVIEW_STOPPED", "The preview stopped while your agent was away. Ask it to carry on."],
    ["PREVIEW_CATCHING_UP_WITH_LIVE", null],
  ] as const)("shows the working card for an unmarked %s preview", (state, message) => {
    const unmarked = preview({ state, markedReady: false, readyAt: null, note: null });
    const overview = studioOverview({ preview: unmarked });

    const card = studioCard(overview, now);

    expect(card).toMatchObject({
      kind: "working",
      message,
      openPreview: "hidden",
      publish: "hidden",
    });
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

type Overview = NonNullable<StudioQuery["sandboxes"]>;
type Preview = NonNullable<Overview["preview"]>;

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
      name: "Issue tracker",
      lastUsedAt: new Date(2026, 11, 10, 16, 2).toISOString(),
      startingData: data,
    },
    agentOfName: "Avery Stone",
    runId: "run",
    buildDigest: digest,
    module: "acme.expenses",
    version: "0.1.2",
    liveVersion: null,
    startingDatabase: "FRESH_DATABASE",
    menuLabel: null,
    markedReady: true,
    startedByAgent: true,
    note: null,
    state: "PREVIEW_READY_TO_PUBLISH",
    readyAt: new Date(2026, 11, 10, 16, 20).toISOString(),
    ...overrides,
  };
}
