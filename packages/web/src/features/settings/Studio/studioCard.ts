import type { StartingData, StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { releaseMoment, TIME } from "./moment";

type Overview = NonNullable<StudioQuery["sandboxes"]>;
type Preview = NonNullable<Overview["preview"]>;
type Attempt = NonNullable<Overview["lastPublishAttempt"]>;

export type ButtonState = "enabled" | "disabled" | "hidden";
export type StepState = "pending" | "active" | "done";

/** What the Studio tab's card shows: its state, its lines and which buttons it offers. */
export type StudioCard = {
  kind:
    | "none"
    | "working"
    | "ready"
    | "stopped"
    | "starting"
    | "catchingUp"
    | "failed"
    | "publishing"
    | "published"
    | "failedAndPutBack"
    | "refused";
  version: string | null;
  agentName: string | null;
  time: string | null;
  /** A line under the title: why nothing shows, or why the card ended. */
  message: string | null;
  /** The ready card's words for the data the preview runs on: sample, or a copy of live's. */
  dataText: string | null;
  /** The module the preview changes, and what the agent said the version adds. */
  module: string | null;
  note: string | null;
  openPreview: ButtonState;
  publish: ButtonState;
  /** The line beside Publish: why it is disabled, or why it is gone. */
  publishNote: string | null;
  /** The publish attempt the card reports, for Dismiss. */
  attemptId: string | null;
};

/** The card for the newest publish attempt until the owner dismisses it, then for the preview. */
export function studioCard(
  overview: Overview,
  now: Date,
  dismissedAttemptId: string | null = null,
): StudioCard {
  const { lastPublishAttempt: attempt } = overview;
  const shown =
    attempt && attempt.id !== dismissedAttemptId
      ? attemptCard(attempt, overview.preview, now)
      : null;
  return shown ?? previewCard(overview, now);
}

/** The three steps of a publish: back up, update data, restart. A lost connection means the restart. */
export function publishSteps(
  attempt: Attempt,
  reachable: boolean,
): [StepState, StepState, StepState] {
  if (!reachable) return ["done", "done", "active"];
  if (attempt.phase === "RELEASE_REQUESTED") return ["active", "pending", "pending"];
  if (attempt.phase === "RELEASE_ACTIVATED") return ["done", "active", "pending"];
  return ["done", "done", "done"];
}

/** The history line of a publish attempt. */
export function historyOutcome(attempt: Attempt): string {
  if (attempt.outcome !== "PUBLISHED") return t(`studio.history.${attempt.outcome}`);
  if (attempt.requestedByViewer) return t("studio.history.PUBLISHED.viewer");
  return t("studio.history.PUBLISHED.person", { name: attempt.requestedBy });
}

/** Who published a version: the owner as "you", else by name. */
export function publishedBy(attempt: Attempt): string {
  if (attempt.requestedByViewer) return t("studio.published.byYou");
  return t("studio.published.by", { name: attempt.requestedBy });
}

/** Whether a publish or undo is under way, so the page rereads often and a lost connection is no error. */
export function isPublishing(attempt: Attempt | null): boolean {
  return (
    attempt?.outcome === "PUBLISH_IN_PROGRESS" || attempt?.outcome === "PUBLISH_UNDO_IN_PROGRESS"
  );
}

/** Whether something changes by itself soon: a publish, an undo, or a preview starting or catching up. */
export function needsPolling({ lastPublishAttempt, preview }: Overview): boolean {
  const state = preview?.state;
  return (
    isPublishing(lastPublishAttempt) ||
    state === "PREVIEW_STARTING" ||
    state === "PREVIEW_CATCHING_UP_WITH_LIVE"
  );
}

/** Whether the page reloads: the publish or undo it watched has just finished, so menus and pages changed. */
export function shouldReload(previous: Attempt | null | undefined, next: Attempt | null): boolean {
  if (!previous || previous.id !== next?.id) return false;
  const publishDone = previous.outcome === "PUBLISH_IN_PROGRESS" && next.outcome === "PUBLISHED";
  const undoDone =
    previous.outcome === "PUBLISH_UNDO_IN_PROGRESS" && next.outcome === "PUBLISH_UNDONE";
  return publishDone || undoDone;
}

function attemptCard(attempt: Attempt, preview: Preview | null, now: Date): StudioCard | null {
  const card = {
    ...base,
    version: attempt.version,
    agentName: attempt.requestedBy,
    time: TIME.format(new Date(attempt.requestedAt)),
    attemptId: attempt.id,
  };
  switch (attempt.outcome) {
    case "PUBLISH_IN_PROGRESS":
      return { ...card, kind: "publishing" };
    case "PUBLISHED":
      // Live until the agent's next change shows: the preview then changes something, or is being rebuilt.
      if (preview && (preview.version !== null || !preview.markedReady)) return null;
      return {
        ...card,
        kind: "published",
        module: attempt.module,
        note: preview?.note ?? null,
        time: releaseMoment(attempt.releasedAt ?? attempt.requestedAt, now),
      };
    case "PUBLISH_FAILED_AND_PUT_BACK":
      return { ...card, kind: "failedAndPutBack" };
    case "PUBLISH_REFUSED_NOTHING_CHANGED":
      return { ...card, kind: "refused", message: refusalText(attempt.refusal) };
    default:
      return null;
  }
}

function previewCard({ preview, releaseRefusal }: Overview, now: Date): StudioCard {
  if (!preview) return { ...base, kind: "none", message: t("studio.card.nothingYet") };
  if (preview.state === "PREVIEW_SAME_AS_LIVE") {
    return { ...base, kind: "none", message: t("studio.card.nothingNew") };
  }
  const card = {
    ...base,
    version: preview.version,
    agentName: preview.agentOfName,
    module: preview.module,
    time: TIME.format(new Date(preview.readyAt ?? preview.sandbox.lastUsedAt)),
  };
  switch (preview.state) {
    case "PREVIEW_STARTING":
      return {
        ...card,
        kind: "starting",
        openPreview: "disabled",
        publish: "disabled",
      };
    case "PREVIEW_STOPPED":
      return { ...card, kind: "stopped", openPreview: "enabled" };
    case "PREVIEW_CATCHING_UP_WITH_LIVE":
      return {
        ...card,
        kind: "catchingUp",
        message: t("studio.card.catchingUp"),
        openPreview: "disabled",
        publish: "disabled",
      };
    case "PREVIEW_RUN_FAILED":
      return { ...card, kind: "failed", message: t("studio.card.failed") };
    default:
      return markedReady(preview, card, now, releaseRefusal);
  }
}

function markedReady(
  preview: Preview,
  card: StudioCard,
  now: Date,
  releaseRefusal: string | null,
): StudioCard {
  // The owner waits for the agent's link rather than opening a half-built preview.
  if (!preview.markedReady) return { ...card, kind: "working" };
  const ready: StudioCard = {
    ...card,
    kind: "ready",
    time: releaseMoment(preview.readyAt ?? preview.sandbox.lastUsedAt, now),
    openPreview: "enabled",
    publish: "enabled",
    dataText: dataTextOf(preview.sandbox.startingData),
    note: preview.note,
  };
  return releaseRefusal ? { ...ready, publish: "disabled", publishNote: releaseRefusal } : ready;
}

function refusalText(refusal: Attempt["refusal"]): string {
  return refusal ? t(`studio.refusal.${refusal}`) : t("studio.card.nothingChanged");
}

function dataTextOf(startingData: StartingData): string {
  return startingData === "FULL_SNAPSHOT" ? t("studio.card.realData") : t("studio.card.sampleData");
}

const base: StudioCard = {
  kind: "none",
  version: null,
  agentName: null,
  time: null,
  message: null,
  dataText: null,
  module: null,
  note: null,
  openPreview: "hidden",
  publish: "hidden",
  publishNote: null,
  attemptId: null,
};

/** The agent's note as the things it adds, a line each, without a leading list mark. */
export function noteLines(note: string): string[] {
  return note
    .split("\n")
    .map((line) => line.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean);
}
