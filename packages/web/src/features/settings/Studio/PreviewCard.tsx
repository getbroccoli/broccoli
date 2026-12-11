import { Check, CircleNotch } from "@phosphor-icons/react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TIME } from "./moment";
import { PublishSteps } from "./PublishSteps";
import { Label } from "./StudioIntro";
import { releaseFailureText } from "./releaseFailureText";
import { historyOutcome, type StudioCard } from "./studioCard";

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
  onUndo: () => void;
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
  onUndo,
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
                  "rounded-full px-2.5 py-0.5 text-xs font-medium",
                  pillToneOf(card.kind),
                )}
              >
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
      {card.kind === "ready" && card.note && <WhatItAdds note={card.note} />}
      {card.kind === "ready" && card.dataText && (
        <p className="text-[13px] text-muted-foreground">{card.dataText}</p>
      )}
      {card.kind === "publishing" && attempt && (
        <PublishSteps attempt={attempt} reachable={!unreachable} />
      )}
    </section>
  );
}

/** The agent's note on the version, a line per thing it adds; a leading list mark is dropped. */
function WhatItAdds({ note }: { note: string }) {
  const lines = note
    .split("\n")
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
  return (
    <div className="mt-2 border-t pt-4">
      <Label>{t("studio.card.adds")}</Label>
      <ul className="flex flex-col gap-2 text-sm">
        {lines.map((line, index) => (
          <li key={index} className="flex items-start gap-2.5 wrap-anywhere">
            <Check size={16} weight="bold" aria-hidden className="mt-0.5 shrink-0 text-brand" />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function titleOf(card: StudioCard): string {
  const version = card.version ?? "";
  switch (card.kind) {
    case "publishing":
      return t("studio.card.publishing.title", { version });
    case "published":
      return t("studio.card.published.title", { version });
    case "failedAndPutBack":
      return t("studio.card.failedAndPutBack.title", { version });
    case "refused":
      return t("studio.card.refused.title", { version });
    default:
      return card.module ?? t("studio.card.version", { version });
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
      return t("studio.card.stopped");
    case "starting":
      return t("studio.card.fromAgent", { agent });
    case "catchingUp":
    case "failed":
      return t("studio.card.fromAgent", { agent });
    case "publishing":
      return attempt?.requestedByViewer
        ? t("studio.card.publishing.byYou", { time })
        : t("studio.card.publishing.byOther", { name: attempt?.requestedBy ?? "", time });
    case "published":
      return t("studio.card.published.line", {
        who: attempt ? historyOutcome(attempt) : "",
        time: attempt ? TIME.format(new Date(attempt.releasedAt ?? attempt.requestedAt)) : "",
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
  if (kind === "failedAndPutBack" || kind === "refused") return "border-red-200 bg-red-50";
  if (kind === "ready") return "bg-blue-50/30";
  return "bg-card";
}

function actionsOf(card: StudioCard): "both" | "dismiss" | null {
  if (card.openPreview !== "hidden") return "both";
  if (card.kind === "published" || card.kind === "failedAndPutBack" || card.kind === "refused") {
    return "dismiss";
  }
  return null;
}
