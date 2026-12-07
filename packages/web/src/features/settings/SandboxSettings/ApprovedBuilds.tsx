import { useQuery } from "@apollo/client/react";
import { useRef, useState } from "react";
import { Button } from "@broccoli/web-sdk/ui";

import {
  type SandboxApprovalsQuery,
  SandboxApprovalsDocument,
  type SandboxBuildContentsFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { ReleaseBuildDialog } from "./ReleaseBuildDialog";
import { buildText, formatReleaseTime } from "./sandboxText";
import { useSandboxRelease } from "./useSandboxRelease";

type ReleaseChoice = SandboxApprovalsQuery["sandboxes"]["approvedBuilds"]["edges"][number]["node"];

type Props = { liveBuild?: SandboxBuildContentsFragment };

export function ApprovedBuilds({ liveBuild }: Props) {
  const { data, error, loading, refetch, fetchMore } = useQuery(SandboxApprovalsDocument, {
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });
  const loadingMore = useRef(false);
  const [failedCursor, setFailedCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReleaseChoice | null>(null);
  const releaseTrigger = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const release = useSandboxRelease(data?.sandboxes.releaseAttempt, refetch);
  const approvals = data?.sandboxes.approvedBuilds;
  const after = approvals?.pageInfo.endCursor;
  const pageFailed = after != null && failedCursor === after;

  const loadMore = async () => {
    if (!after || loading || loadingMore.current) return;
    loadingMore.current = true;
    setFailedCursor(null);
    try {
      await fetchMore({
        variables: { after },
        updateQuery: (current, { fetchMoreResult }) => appendPage(current, fetchMoreResult, after),
      });
    } catch {
      setFailedCursor(after);
    } finally {
      loadingMore.current = false;
    }
  };

  const hasStatus = Boolean(release.attempt || release.checking || release.statusMissing);
  if (error && !hasStatus) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-sm text-destructive">{t("sandboxes.approval.loadFailed")}</p>
        <Button type="button" variant="outline" onClick={() => void refetch().catch(() => {})}>
          {t("sandboxes.retry")}
        </Button>
      </div>
    );
  }
  if (!approvals?.edges.length && !hasStatus) return null;
  return (
    <section aria-labelledby="approved-builds-title" className="flex flex-col gap-3">
      <h3 ref={heading} id="approved-builds-title" tabIndex={-1} className="font-medium">
        {t("sandboxes.approval.history")}
      </h3>
      <ReleaseStatus release={release} />
      {data?.sandboxes.releaseRefusal && approvals?.edges.length ? (
        <p className="text-sm text-muted-foreground">{data.sandboxes.releaseRefusal}</p>
      ) : null}
      {approvals?.edges.map(({ node }) => {
        const label = buildText(node.build.release, node.build.packages);
        const available = !error && node.canRelease && Boolean(liveBuild);
        return (
          <div
            key={node.id}
            className="flex flex-wrap items-start gap-3 rounded-xl border border-border px-4 py-3"
          >
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer text-sm font-medium wrap-anywhere">
                {available && !release.busy
                  ? t("sandboxes.releaseRequest.ready", { build: label })
                  : label}
              </summary>
              <p className="my-2 text-sm text-muted-foreground wrap-anywhere">
                {t("sandboxes.approval.approvedTested", {
                  who: node.approvedBy,
                  when: formatReleaseTime(node.approvedAt),
                  sandbox: node.sandboxName,
                })}
              </p>
              <BuildContents build={node.build} />
            </details>
            {available && (
              <Button
                type="button"
                variant="outline"
                disabled={release.busy}
                onClick={(event) => {
                  releaseTrigger.current = event.currentTarget;
                  release.reset();
                  setSelected(node);
                }}
              >
                {t(
                  node.releaseAttempt?.phase === "RELEASE_REFUSED"
                    ? "sandboxes.releaseRequest.retry"
                    : "sandboxes.releaseRequest.action",
                )}
              </Button>
            )}
          </div>
        );
      })}
      {selected && liveBuild && (
        <ReleaseBuildDialog
          approval={selected}
          liveBuild={liveBuild}
          returnFocus={releaseTrigger}
          pending={release.requestPending}
          error={release.refusal}
          onClose={() => {
            release.reset();
            setSelected(null);
          }}
          onConfirm={async () => {
            const accepted = await release.confirm({
              approvedBuildId: selected.id,
              previousAttemptId: selected.releaseAttempt?.id ?? null,
              build: buildText(selected.build.release, selected.build.packages),
              sandbox: selected.sandboxName,
            });
            if (accepted) releaseTrigger.current = heading.current;
            return accepted;
          }}
        />
      )}
      {pageFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t("sandboxes.approval.pageFailed")}
        </p>
      )}
      {approvals?.pageInfo.hasNextPage && after && (
        <Button
          className="self-start"
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => void loadMore()}
        >
          {t(pageFailed ? "sandboxes.retry" : "sandboxes.approval.more")}
        </Button>
      )}
    </section>
  );
}

type ReleaseStatusProps = { release: ReturnType<typeof useSandboxRelease> };

function ReleaseStatus({ release }: ReleaseStatusProps) {
  const { attempt, watchedBuild } = release;
  return (
    <>
      {attempt && (
        <div role="status" className="rounded-xl border border-border px-4 py-3">
          <p className="text-sm font-medium wrap-anywhere">
            {t("sandboxes.releaseRequest.status", {
              build: buildText(attempt.approval.build.release, attempt.approval.build.packages),
            })}
          </p>
          <p className="mt-1 text-sm">
            {attempt.refusal
              ? t(`sandboxes.releaseRequest.refusal.${attempt.refusal}`)
              : t(`sandboxes.releaseRequest.phase.${attempt.phase}`)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {attempt.phase === "RELEASED" && attempt.releasedAt
              ? t("sandboxes.releaseRequest.released", {
                  who: attempt.requestedBy,
                  when: formatReleaseTime(attempt.releasedAt),
                  sandbox: attempt.approval.sandboxName,
                })
              : t("sandboxes.releaseRequest.requested", {
                  who: attempt.requestedBy,
                  when: formatReleaseTime(attempt.requestedAt),
                })}
          </p>
        </div>
      )}
      {release.superseded && (
        <p role="status" className="text-sm">
          {t("sandboxes.releaseRequest.superseded")}
        </p>
      )}
      {watchedBuild && (release.statusUnavailable || release.statusMissing || release.checking) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">
            {t(
              release.statusUnavailable
                ? "sandboxes.releaseRequest.statusUnavailable"
                : release.statusMissing
                  ? "sandboxes.releaseRequest.statusMissing"
                  : "sandboxes.releaseRequest.checking",
              watchedBuild,
            )}
          </p>
          {(release.statusUnavailable || release.statusMissing) && (
            <Button type="button" variant="outline" onClick={release.checkStatus}>
              {t("sandboxes.releaseRequest.checkStatus")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function appendPage(current: SandboxApprovalsQuery, page: SandboxApprovalsQuery, after: string) {
  const tail = current?.sandboxes?.approvedBuilds;
  // A refresh may have replaced the first page while this one was in flight.
  if (tail?.pageInfo?.endCursor !== after) return current;

  const incoming = page.sandboxes.approvedBuilds;
  const seen = new Set(tail.edges.map(({ node }) => node.id));
  const edges = [...tail.edges];
  for (const edge of incoming.edges) {
    if (seen.has(edge.node.id)) continue;
    seen.add(edge.node.id);
    edges.push(edge);
  }
  return {
    sandboxes: {
      ...current.sandboxes,
      approvedBuilds: { ...incoming, edges },
    },
  };
}
