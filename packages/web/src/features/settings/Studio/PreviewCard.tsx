import { CircleNotch } from "@phosphor-icons/react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TIME } from "./moment";
import { PublishSteps } from "./PublishSteps";
import { releaseFailureText } from "./releaseFailureText";
import { historyOutcome, type StudioCard } from "./studioCard";

type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

type Props = {
  card: StudioCard;
  /** The publish attempt the card reports, for its failure and who started it. */
  attempt: Attempt | null;
  autoPublish: boolean;
  /** The version the team uses now, for the line after a failed publish. */
  liveVersion: string | null;
  /** False while Broccoli cannot be read mid-restart. */
  unreachable: boolean;
  busy: boolean;
  onTryIt: () => void;
  onPublish: () => void;
  onDismiss: () => void;
  onUndo: () => void;
};

/** The Studio tab's card, in the state the card decision gave it. */
export function PreviewCard({
  card,
  attempt,
  autoPublish,
  liveVersion,
  unreachable,
  busy,
  onTryIt,
  onPublish,
  onDismiss,
  onUndo,
}: Props) {
  if (card.kind === "none") {
    return (
      <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
        {card.message}
      </p>
    );
  }
  const agent = card.agentName ? t("studio.card.agentOf", { name: card.agentName }) : "";
  const failure = attempt ? releaseFailureText(attempt) : null;
  return (
    <section className={cn("flex flex-col gap-3 rounded-xl border p-5", toneOf(card.kind))}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold">{titleOf(card)}</h3>
            {pillOf(card) && (
              <span className={cn("rounded-full px-2 py-0.5 text-xs", pillToneOf(card.kind))}>
                {pillOf(card)}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {lineOf(card, agent, liveVersion ?? "", attempt)}
            {suffixOf(card, autoPublish) && ` · ${suffixOf(card, autoPublish)}`}
          </p>
          {(card.kind === "starting" || card.kind === "catchingUp") && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleNotch size={16} className="shrink-0 animate-spin text-blue-600" />
              {card.kind === "starting" ? t("studio.card.starting") : card.message}
            </p>
          )}
          {card.kind === "failed" && (
            <p className="text-sm text-muted-foreground wrap-anywhere">{card.message}</p>
          )}
          {card.kind === "didntPublish" && (
            <p className="text-sm wrap-anywhere">
              {t("studio.card.didntPublish.told", {
                agent: card.agentName ? t("studio.card.agentOf", { name: card.agentName }) : "",
              })}
            </p>
          )}
          {failure && (card.kind === "didntPublish" || card.kind === "refused") && (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer underline underline-offset-2">
                {t("studio.card.showError")}
              </summary>
              <p className="mt-1 wrap-anywhere">{failure}</p>
            </details>
          )}
          {card.kind === "published" && (
            <p className="text-sm">
              {t("studio.card.published.changedMind")}{" "}
              <button
                type="button"
                onClick={onUndo}
                className="underline underline-offset-2 hover:text-foreground"
              >
                {t("studio.undo.action")}
              </button>
            </p>
          )}
        </div>
        {actionsOf(card) && (
          <div className="flex gap-2 max-sm:w-full">
            {actionsOf(card) === "both" && (
              <Button
                variant="outline"
                className="max-sm:flex-1"
                disabled={card.tryIt === "disabled" || busy}
                onClick={onTryIt}
              >
                {t("studio.card.tryIt")}
              </Button>
            )}
            {actionsOf(card) === "both" && card.publish !== "hidden" && (
              <Button
                className="max-sm:flex-1"
                disabled={card.publish === "disabled"}
                onClick={onPublish}
              >
                {t("studio.card.publish")}
              </Button>
            )}
            {actionsOf(card) === "dismiss" && (
              <Button variant="outline" className="max-sm:flex-1" onClick={onDismiss}>
                {t("studio.card.dismiss")}
              </Button>
            )}
          </div>
        )}
      </div>
      {card.kind === "publishing" && attempt && (
        <PublishSteps attempt={attempt} reachable={!unreachable} />
      )}
    </section>
  );
}

function titleOf(card: StudioCard): string {
  const version = card.version ?? "";
  switch (card.kind) {
    case "publishing":
      return t("studio.card.publishing.title", { version });
    case "published":
      return t("studio.card.published.title", { version });
    case "didntPublish":
      return t("studio.card.didntPublish.title", { version });
    case "refused":
      return t("studio.card.refused.title", { version });
    default:
      return t("studio.card.version", { version });
  }
}

function lineOf(
  card: StudioCard,
  agent: string,
  liveVersion: string,
  attempt: Attempt | null,
): string {
  const time = card.time ?? "";
  switch (card.kind) {
    case "ready":
      return t("studio.card.ready", {
        agent,
        time,
        sample: t("studio.card.sampleData"),
      });
    case "working":
      return t("studio.card.working", { agent, time });
    case "stopped":
      return t("studio.card.stopped");
    case "starting":
      return t("studio.card.fromAgent", { agent });
    case "catchingUp":
    case "failed":
      return t("studio.card.fromAgent", { agent });
    case "publishing":
      return attempt?.requestedByViewer
        ? t("studio.card.publishing.byYou", { time })
        : t("studio.card.publishing.byAgent", { agent, time });
    case "published":
      return t("studio.card.published.line", {
        who: attempt ? historyOutcome(attempt) : "",
        time: attempt ? TIME.format(new Date(attempt.releasedAt ?? attempt.requestedAt)) : "",
      });
    case "didntPublish":
      return liveVersion
        ? t("studio.card.didntPublish.line", { time, live: liveVersion })
        : t("studio.card.didntPublish.lineNoLive", { time });
    default:
      return card.message ?? "";
  }
}

function suffixOf(card: StudioCard, autoPublish: boolean): string | null {
  if (card.kind === "ready") return card.publishNote;
  if (card.kind === "working" && autoPublish) return t("studio.card.autoPublish");
  return null;
}

function pillOf(card: StudioCard): string | null {
  if (card.kind === "ready") return t("studio.card.ready.pill");
  if (card.kind === "working") return t("studio.card.working.pill");
  if (card.kind === "failed") return t("studio.card.failed.pill");
  return null;
}

function pillToneOf(kind: StudioCard["kind"]): string {
  if (kind === "ready") return "bg-blue-100 text-blue-800";
  if (kind === "failed") return "bg-red-100 text-red-800";
  return "bg-muted text-muted-foreground";
}

function toneOf(kind: StudioCard["kind"]): string {
  if (kind === "published") return "border-emerald-200 bg-emerald-50";
  if (kind === "didntPublish" || kind === "refused") return "border-red-200 bg-red-50";
  return "bg-card";
}

function actionsOf(card: StudioCard): "both" | "dismiss" | null {
  if (card.tryIt !== "hidden") return "both";
  if (card.kind === "published" || card.kind === "didntPublish" || card.kind === "refused") {
    return "dismiss";
  }
  return null;
}
