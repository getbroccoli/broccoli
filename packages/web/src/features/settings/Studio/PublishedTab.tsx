import { useQuery } from "@apollo/client/react";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import {
  AppMenuDocument,
  ManualProcessesDocument,
  ModulesSettingsDocument,
  StudioDocument,
  type ModuleStopReason,
  type StudioQuery,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { historyMoment, releaseMoment } from "./moment";
import { moduleMenuEntryOf } from "./moduleMenu";
import { summaryLineOf } from "./noteSections";
import { historyOutcome, isPublishing, publishedBy } from "./publishAttempt";
import { WhatItAdds } from "./WhatItAdds";

type HistoryNode = NonNullable<
  StudioQuery["sandboxes"]
>["publishAttempts"]["edges"][number]["node"];

type Props = {
  /** The version a pending Undo puts back, when this page watched the owner confirm it. */
  undoPrevious: string | null;
  onUndo: () => void;
};

/** The Published tab: the version the team uses, the publishes since, and Undo at the bottom. */
export function PublishedTab({ undoPrevious, onUndo }: Props) {
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const { data, fetchMore } = useQuery(StudioDocument, { fetchPolicy: "cache-first" });
  const pages = useQuery(AppMenuDocument, { fetchPolicy: "cache-first" }).data?.appMenu ?? [];
  const processes =
    useQuery(ManualProcessesDocument, { fetchPolicy: "cache-first" }).data?.manualProcesses ?? [];
  const optionalModules =
    useQuery(ModulesSettingsDocument, { fetchPolicy: "cache-first" }).data?.optionalModules ?? [];
  const menu = { pages, processes };
  const overview = data?.sandboxes;
  const live = overview?.activeRelease ?? null;
  const liveEntry = live ? moduleMenuEntryOf(menu, live.module) : null;
  const liveOff = live
    ? (optionalModules.find((one) => one.moduleId === live.module)?.off ?? null)
    : null;
  const stopped = liveOff?.cause === "STOPPED_WORKING";
  const neededId = liveOff?.neededModuleId ?? null;
  const neededName = neededId
    ? (optionalModules.find((one) => one.moduleId === neededId)?.name ?? neededId)
    : null;
  const offReasonLine = stopped ? offReasonText(liveOff?.reason ?? null, neededName) : null;
  const attempts = overview?.publishAttempts;
  const previous = live && attempts ? versionBefore(attempts.edges, live.id) : null;
  const publishing = isPublishing(overview?.lastPublishAttempt ?? null);
  const now = new Date();

  const loadMore = async (after: string) => {
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      await fetchMore({
        variables: { after },
        updateQuery: (current, { fetchMoreResult }) =>
          current.sandboxes.publishAttempts.pageInfo.endCursor === after
            ? {
                ...current,
                sandboxes: {
                  ...fetchMoreResult.sandboxes,
                  publishAttempts: {
                    ...fetchMoreResult.sandboxes.publishAttempts,
                    edges: [
                      ...current.sandboxes.publishAttempts.edges,
                      ...fetchMoreResult.sandboxes.publishAttempts.edges,
                    ],
                  },
                },
              }
            : current,
      });
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {live ? (
        <section className="rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-lg font-semibold wrap-anywhere">
              {liveEntry?.label ?? live.module}
            </h3>
            {liveOff?.cause === "TURNED_OFF_BY_ADMIN" ? (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {t("studio.published.off")}
              </span>
            ) : stopped ? (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">
                {t("studio.published.stoppedWorking")}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                {t("studio.published.live")}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {t("studio.card.version", { version: live.version })} ·{" "}
            {live.outcome === "PUBLISH_UNDO_IN_PROGRESS"
              ? undoPrevious
                ? t("studio.undo.puttingBack", { previous: undoPrevious })
                : t("studio.undo.puttingBackShort")
              : `${t("studio.published.uses")} · ${publishedBy(live)} ${releaseMoment(live.releasedAt ?? live.requestedAt, now)}`}
          </p>
          {offReasonLine && (
            <p className="text-sm text-muted-foreground wrap-anywhere">{offReasonLine}</p>
          )}
          {live.note && <WhatItAdds note={live.note} noteSince={previous} />}
        </section>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          {t("studio.published.none")}
        </p>
      )}
      {attempts && attempts.edges.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            {t("studio.history.heading")}
          </h3>
          <ul className="divide-y rounded-xl border">
            {attempts.edges.map(({ node }) => (
              <HistoryRow
                key={node.id}
                node={node}
                label={moduleMenuEntryOf(menu, node.module)?.label ?? node.module}
                now={now}
                isLive={node.id === live?.id}
              />
            ))}
          </ul>
          {attempts.pageInfo.hasNextPage && attempts.pageInfo.endCursor && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={loadingMore}
              onClick={() => void loadMore(attempts.pageInfo.endCursor ?? "")}
            >
              {t("studio.history.more")}
            </Button>
          )}
        </section>
      )}
      {moreFailed && !publishing && (
        <p role="alert" className="text-sm text-destructive">
          {t("studio.history.pageFailed")}
        </p>
      )}
      {live && (
        <section
          aria-labelledby="studio-danger-zone-title"
          className="flex flex-col gap-3 rounded-xl border border-destructive/30 p-4"
        >
          <h3 id="studio-danger-zone-title" className="text-sm font-semibold text-destructive">
            {t("studio.undo.danger")}
          </h3>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
              <p className="font-medium wrap-anywhere">
                {t("studio.undo.heading", { version: live.version })}
              </p>
              <p className="text-muted-foreground">{t("studio.undo.explain")}</p>
            </div>
            <Button
              variant="destructive"
              disabled={live.outcome === "PUBLISH_UNDO_IN_PROGRESS"}
              onClick={onUndo}
            >
              {t("studio.undo.action")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/** One publish since: its version, module, outcome, the first line of its note unless it is live's, and time. */
function HistoryRow({
  node,
  label,
  now,
  isLive,
}: {
  node: HistoryNode;
  label: string;
  now: Date;
  isLive: boolean;
}) {
  const summary = node.releasedAt && node.note && !isLive ? summaryLineOf(node.note) : null;
  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{node.version}</span>
      <span className="min-w-0 flex-1 wrap-anywhere">
        {label} · {historyOutcome(node)}
        {summary && <span className="mt-0.5 block truncate text-muted-foreground">{summary}</span>}
      </span>
      <span className="shrink-0 text-muted-foreground">
        {historyMoment(node.releasedAt ?? node.requestedAt, now)}
      </span>
    </li>
  );
}

/** The line under a stopped module's version saying why, or null when its reason needs no words. */
function offReasonText(reason: ModuleStopReason | null, neededName: string | null): string | null {
  if (reason === null || reason === "START_FAILED") return null;
  return t(`studio.published.off.${reason}`, { name: neededName ?? "" });
}

/** The version live replaced: its module's newest publish below live's in History that stayed; null when none shows. */
// shortcut: reads only History's loaded pages, so many other modules' publishes in between hide it;
// have the server return the previous version with the live release if that shows up in use.
function versionBefore(edges: readonly { node: HistoryNode }[], liveId: string): string | null {
  const at = edges.findIndex(({ node }) => node.id === liveId);
  const live = edges[at]?.node;
  if (!live) return null;
  return (
    edges
      .slice(at + 1)
      .find(
        ({ node }) => node.module === live.module && node.releasedAt && !node.revert?.revertedAt,
      )?.node.version ?? null
  );
}
