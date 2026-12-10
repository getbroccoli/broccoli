import { useQuery } from "@apollo/client/react";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { StudioDocument, type StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { historyMoment, releaseMoment } from "./moment";
import { historyOutcome, isPublishing } from "./studioCard";

type LiveRelease = NonNullable<NonNullable<StudioQuery["sandboxes"]>["activeRelease"]>;

type Props = {
  /** The version a pending Undo puts back, when this page watched the owner confirm it. */
  undoPrevious: string | null;
  onUndo: () => void;
};

/** The Published tab: the version the team uses, and the publishes since. */
export function PublishedTab({ undoPrevious, onUndo }: Props) {
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const { data, fetchMore } = useQuery(StudioDocument, { fetchPolicy: "cache-first" });
  const overview = data?.sandboxes;
  const live = overview?.activeRelease ?? null;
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
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
          <p className="text-sm wrap-anywhere">
            <span className="font-semibold">
              {t("studio.card.version", { version: live.version })}
            </span>{" "}
            ·{" "}
            {live.outcome === "PUBLISH_UNDO_IN_PROGRESS" ? (
              undoPrevious ? (
                t("studio.undo.puttingBack", { previous: undoPrevious })
              ) : (
                t("studio.undo.puttingBackShort")
              )
            ) : (
              <span className="text-muted-foreground">
                {t("studio.published.uses")} · {publishedBy(live)}{" "}
                {releaseMoment(live.releasedAt ?? live.requestedAt, now, "short")}
              </span>
            )}
          </p>
          <Button
            variant="outline"
            disabled={live.outcome === "PUBLISH_UNDO_IN_PROGRESS"}
            onClick={onUndo}
          >
            {t("studio.undo.action")}
          </Button>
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
              <li key={node.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-12 shrink-0 text-muted-foreground tabular-nums">
                  {node.version}
                </span>
                <span className="min-w-0 flex-1 wrap-anywhere">{historyOutcome(node)}</span>
                <span className="shrink-0 text-muted-foreground">
                  {historyMoment(node.releasedAt ?? node.requestedAt, now)}
                </span>
              </li>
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
    </div>
  );
}

/** Who published the live version: the owner as "you", else their agent by name. */
function publishedBy(live: LiveRelease): string {
  if (live.requestedByViewer) return t("studio.published.byYou");
  if (live.requestedByAgent) {
    return t("studio.published.byAgent", {
      agent: t("studio.card.agentOf", { name: live.requestedBy }),
    });
  }
  return t("studio.published.by", { name: live.requestedBy });
}
