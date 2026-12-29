import type { StartingData, StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { versionBefore } from "./liveRelease";
import { releaseMoment, TIME } from "./moment";
import { isPublishing } from "./publishAttempt";

type Overview = NonNullable<StudioQuery["sandboxes"]>;
type Preview = NonNullable<Overview["preview"]>;
type Attempt = NonNullable<Overview["lastPublishAttempt"]>;

export type ButtonState = "enabled" | "disabled" | "hidden";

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
  dataNote: string | null;
  /** The module the preview changes, and what the agent said the version adds. */
  module: string | null;
  /** The name its agent gave the preview, or the live module's name. */
  name: string | null;
  note: string | null;
  noteSince: string | null;
  openPreview: ButtonState;
  publish: ButtonState;
  /** The line beside Publish: why it is disabled, or why it is gone. */
  publishNote: string | null;
  /** The publish attempt the card reports, for Dismiss. */
  attemptId: string | null;
};

/** The card for the publish in progress, its result until dismissed, or the preview. */
export function studioCard(
  overview: Overview,
  now: Date,
  dismissedAttemptId: string | null = null,
  publishRequested = false,
): StudioCard {
  const { lastPublishAttempt: attempt } = overview;
  if (publishRequested && attempt?.outcome !== "PUBLISH_IN_PROGRESS") {
    return {
      ...base,
      kind: "publishing",
      version: overview.preview?.version ?? null,
    };
  }
  const shown =
    attempt && attempt.id !== dismissedAttemptId ? attemptCard(attempt, overview, now) : null;
  return shown ?? previewCard(overview, now);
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

function attemptCard(
  attempt: Attempt,
  { preview, publishAttempts }: Overview,
  now: Date,
): StudioCard | null {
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
      // Live until the agent's next change shows: a preview that changes something, is being rebuilt or is ready.
      if (preview && !rebuildingLive(preview)) return null;
      return {
        ...card,
        kind: "published",
        name: attempt.moduleName,
        note: attempt.note,
        noteSince: versionBefore(publishAttempts.edges, attempt.id),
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

/** A marked preview that carries live's packages while it restarts or catches up after a publish. */
function rebuildingLive(preview: Preview): boolean {
  return (
    preview.version === null && preview.markedReady && preview.state !== "PREVIEW_READY_TO_PUBLISH"
  );
}

/** On live's build and marked, or restarted by Broccoli or the owner; an agent's unmarked run there is its first start. */
function hasNothingNew(preview: Preview): boolean {
  return (
    preview.state === "PREVIEW_SAME_AS_LIVE" && (preview.markedReady || !preview.startedByAgent)
  );
}

function previewCard({ preview, releaseRefusal }: Overview, now: Date): StudioCard {
  if (!preview) return { ...base, kind: "none", message: t("studio.card.nothingYet") };
  if (hasNothingNew(preview)) {
    return { ...base, kind: "none", message: t("studio.card.nothingNew") };
  }
  const card = {
    ...base,
    version: preview.version,
    agentName: preview.agentOfName,
    module: preview.module,
    name: preview.sandbox.name,
    time: TIME.format(new Date(preview.readyAt ?? preview.sandbox.lastUsedAt)),
  };
  // The owner waits for the agent's link rather than opening a half-built preview.
  if (!preview.markedReady && preview.state !== "PREVIEW_RUN_FAILED") {
    const stopped = preview.state === "PREVIEW_STOPPED";
    return { ...card, kind: "working", message: stopped ? t("studio.card.working.stopped") : null };
  }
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
      return readyCard(preview, card, now, releaseRefusal);
  }
}

function readyCard(
  preview: Preview,
  card: StudioCard,
  now: Date,
  releaseRefusal: string | null,
): StudioCard {
  const ready: StudioCard = {
    ...card,
    kind: "ready",
    time: releaseMoment(preview.readyAt ?? preview.sandbox.lastUsedAt, now),
    openPreview: "enabled",
    publish: "enabled",
    dataText: dataTextOf(preview.sandbox.startingData),
    dataNote: dataNoteOf(preview.startingDatabase),
    note: preview.note,
    noteSince: preview.liveVersion,
  };
  return releaseRefusal ? { ...ready, publish: "disabled", publishNote: releaseRefusal } : ready;
}

function refusalText(refusal: Attempt["refusal"]): string {
  return refusal ? t(`studio.refusal.${refusal}`) : t("studio.card.nothingChanged");
}

function dataTextOf(startingData: StartingData): string {
  return startingData === "FULL_SNAPSHOT" ? t("studio.card.realData") : t("studio.card.sampleData");
}

function dataNoteOf(startingDatabase: Preview["startingDatabase"]): string | null {
  if (startingDatabase === "KEPT_DATABASE") return t("studio.card.keptData");
  if (startingDatabase === "FRESH_DATABASE_AFTER_CHANGED_MIGRATION") {
    return t("studio.card.dataResetAfterChangedMigration");
  }
  return null;
}

const base: StudioCard = {
  kind: "none",
  version: null,
  agentName: null,
  time: null,
  message: null,
  dataText: null,
  dataNote: null,
  module: null,
  name: null,
  note: null,
  noteSince: null,
  openPreview: "hidden",
  publish: "hidden",
  publishNote: null,
  attemptId: null,
};
