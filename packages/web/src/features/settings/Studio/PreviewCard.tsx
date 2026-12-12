import { CircleNotch } from "@phosphor-icons/react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PublishSteps } from "./PublishSteps";
import { releaseFailureText } from "./releaseFailureText";
import { publishedBy } from "./publishAttempt";
import type { StudioCard } from "./studioCard";
import { WhatItAdds } from "./WhatItAdds";

type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

type Props = {
  card: StudioCard;
  /** The publish attempt the card reports, for its failure and who started it. */
  attempt: Attempt | null;
  /** The version the team uses now, for the line after a failed publish. */
  liveVersion: string | null;
  /** Whether Broccoli cannot be read mid-restart. */
  unreachable: boolean;
  busy: boolean;
  onPreview: () => void;
  onPublish: () => void;
  onDismiss: () => void;
};

/** The Studio tab's card, in the state the card decision gave it. */
export function PreviewCard({
  card,
  attempt,
  liveVersion,
  unreachable,
  busy,
  onPreview,
  onPublish,
  onDismiss,
}: Props) {
  const agent = card.agentName ? t("studio.card.agentOf", { name: card.agentName }) : "";
  const failure = attempt ? releaseFailureText(attempt) : null;
  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-2xl border px-7 py-6 shadow-xs",
        toneOf(card.kind),
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-xl leading-7 font-semibold wrap-anywhere">{titleOf(card)}</h3>
            {pillOf(card) && (
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
                  pillToneOf(card.kind),
                )}
              >
                {card.kind === "working" && (
                  <CircleNotch size={12} aria-hidden className="animate-spin" />
                )}
                {pillOf(card)}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {lineOf(card, agent, liveVersion ?? "", attempt)}
            {card.kind === "ready" && card.publishNote && ` · ${card.publishNote}`}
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
          {card.kind === "failedAndPutBack" && (
            <p className="text-sm wrap-anywhere">
              {t("studio.card.failedAndPutBack.told", { agent })}
            </p>
          )}
          {failure && (card.kind === "failedAndPutBack" || card.kind === "refused") && (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer underline underline-offset-2">
                {t("studio.card.showError")}
              </summary>
              <p className="mt-1 wrap-anywhere">{failure}</p>
            </details>
          )}
        </div>
        {actionsOf(card) && (
          <div className="flex gap-2 max-sm:w-full">
            {actionsOf(card) === "both" && (
              <Button
                className="max-sm:flex-1"
                disabled={card.openPreview === "disabled" || busy}
                onClick={onPreview}
              >
                {t("studio.card.preview")}
              </Button>
            )}
            {actionsOf(card) === "both" && card.publish !== "hidden" && (
              <Button
                variant="outline"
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
      {(card.kind === "ready" || card.kind === "published") && card.note && (
        <WhatItAdds note={card.note} noteSince={card.noteSince} />
      )}
      {card.kind === "working" && (
        <p className="mt-2 border-t pt-4 text-sm text-muted-foreground">
          {card.message ?? t("studio.card.working.next")}
        </p>
      )}
      {card.kind === "ready" && card.dataText && (
        <div className="flex flex-col gap-1 text-[13px] text-muted-foreground">
          <p>{card.dataText}</p>
          {card.dataNote && <p>{card.dataNote}</p>}
        </div>
      )}
      {card.kind === "publishing" && <PublishSteps attempt={attempt} reachable={!unreachable} />}
    </section>
  );
}

function titleOf(card: StudioCard): string {
  const version = card.version ?? "";
  switch (card.kind) {
    case "publishing":
      return t("studio.card.publishing.title", { version });
    case "failedAndPutBack":
      return t("studio.card.failedAndPutBack.title", { version });
    case "refused":
      return t("studio.card.refused.title", { version });
    case "working":
      return t("studio.card.working.title");
    default:
      // A preview that changes several modules names none.
      return (
        card.sandboxName ??
        card.module ??
        (card.version ? t("studio.card.version", { version }) : t("studio.card.changes"))
      );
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
      return t("studio.card.ready", { version: card.version ?? "", agent, time });
    case "working":
      return t("studio.card.working", { agent, time });
    case "stopped":
      return t("studio.card.stopped", { version: card.version ?? "" });
    case "starting":
      return t("studio.card.fromAgent", { agent });
    case "catchingUp":
    case "failed":
      return t("studio.card.fromAgent", { agent });
    case "publishing":
      if (!attempt) return t("studio.card.publishing.requested");
      return attempt.requestedByViewer
        ? t("studio.card.publishing.byYou", { time })
        : t("studio.card.publishing.byOther", { name: attempt.requestedBy, time });
    case "published":
      return t("studio.card.live.line", {
        version: card.version ?? "",
        who: attempt ? publishedBy(attempt) : "",
        time,
      });
    case "failedAndPutBack":
      return liveVersion
        ? t("studio.card.failedAndPutBack.line", { time, live: liveVersion })
        : t("studio.card.failedAndPutBack.lineNoLive", { time });
    default:
      return card.message ?? "";
  }
}

function pillOf(card: StudioCard): string | null {
  if (card.kind === "ready") return t("studio.card.ready.pill");
  if (card.kind === "working") return card.message ? null : t("studio.card.working.pill");
  if (card.kind === "failed") return t("studio.card.failed.pill");
  if (card.kind === "published") return t("studio.card.live.pill");
  return null;
}

function pillToneOf(kind: StudioCard["kind"]): string {
  if (kind === "ready") return "bg-blue-100 text-blue-800";
  if (kind === "failed") return "bg-red-100 text-red-800";
  if (kind === "published") return "bg-emerald-100 text-emerald-800";
  if (kind === "working") return "bg-amber-100 text-amber-900";
  return "bg-muted text-muted-foreground";
}

function toneOf(kind: StudioCard["kind"]): string {
  if (kind === "published") return "bg-emerald-50/50";
  if (kind === "failedAndPutBack" || kind === "refused") return "border-red-200 bg-red-50";
  if (kind === "ready") return "bg-blue-50/30";
  return "bg-card";
}

function actionsOf(card: StudioCard): "both" | "dismiss" | null {
  if (card.openPreview !== "hidden") return "both";
  if (card.kind === "failedAndPutBack" || card.kind === "refused") {
    return "dismiss";
  }
  return null;
}
