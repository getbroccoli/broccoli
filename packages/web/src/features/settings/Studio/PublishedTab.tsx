import { useQuery } from "@apollo/client/react";
import { Button } from "@getbroccoli/web-sdk/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import {
  AppMenuDocument,
  ManualProcessesDocument,
  StudioDocument,
  type StudioQuery,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { historyMoment, releaseMoment } from "./moment";
import { type ModuleMenu, type ModuleMenuEntry, moduleMenuEntryOf } from "./moduleMenu";
import { historyOutcome, isPublishing, publishedBy } from "./publishAttempt";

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
  const menu = { pages, processes };
  const overview = data?.sandboxes;
  const live = overview?.activeRelease ?? null;
  const liveEntry = live ? moduleMenuEntryOf(menu, live.module) : null;
  const attempts = overview?.publishAttempts;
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
          <p className="text-sm wrap-anywhere">
            <span className="font-semibold">
              {t("studio.card.version", { version: live.version })}
            </span>{" "}
            · <ModuleName entry={liveEntry} module={live.module} /> ·{" "}
            {live.outcome === "PUBLISH_UNDO_IN_PROGRESS" ? (
              undoPrevious ? (
                t("studio.undo.puttingBack", { previous: undoPrevious })
              ) : (
                t("studio.undo.puttingBackShort")
              )
            ) : (
              <span className="text-muted-foreground">
                {t("studio.published.uses")} · {publishedBy(live)}{" "}
                {releaseMoment(live.releasedAt ?? live.requestedAt, now)}
              </span>
            )}
          </p>
          <div className="flex items-center gap-2">
            <OpenMenuEntry entry={liveEntry} />
            <Button
              variant="outline"
              disabled={live.outcome === "PUBLISH_UNDO_IN_PROGRESS"}
              onClick={onUndo}
            >
              {t("studio.undo.action")}
            </Button>
          </div>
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
              <HistoryRow key={node.id} node={node} menu={menu} now={now} />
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

/** One publish since, naming the module it published and opening it. */
function HistoryRow({ node, menu, now }: { node: HistoryNode; menu: ModuleMenu; now: Date }) {
  const entry = moduleMenuEntryOf(menu, node.module);
  return (
    <li className="flex items-center gap-3 px-4 py-3 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{node.version}</span>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <ModuleName entry={entry} module={node.module} /> · {historyOutcome(node)}
      </span>
      <OpenMenuEntry entry={entry} />
      <span className="shrink-0 text-muted-foreground">
        {historyMoment(node.releasedAt ?? node.requestedAt, now)}
      </span>
    </li>
  );
}

/** The module's menu label, else its id while live's menu does not show it. */
function ModuleName({ entry, module }: { entry: ModuleMenuEntry | null; module: string }) {
  return <>{entry?.label ?? module}</>;
}

/** Opens the module's first menu entry; nothing when live's menu does not show it yet. */
function OpenMenuEntry({ entry }: { entry: ModuleMenuEntry | null }) {
  if (!entry) return null;
  const label = t("studio.published.open");
  return (
    <Button
      variant="ghost"
      size="sm"
      className="shrink-0"
      render={
        entry.kind === "page" ? (
          <Link to="/$" params={{ _splat: entry.path.slice(1) }} />
        ) : (
          <Link
            to="/apps/$moduleId/$processKey/{-$recordId}"
            params={{ moduleId: entry.moduleId, processKey: entry.key }}
          />
        )
      }
    >
      {label}
    </Button>
  );
}

