import { useLazyQuery, useQuery } from "@apollo/client/react";
import { useRef, useState } from "react";
import { useCache } from "@broccoli/web-sdk/data";
import { Button } from "@broccoli/web-sdk/ui";

import {
  type SandboxApprovalsQuery,
  SandboxApprovalsDocument,
  type SandboxBuildContentsFragment,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import {
  appendSandboxApprovalPage,
  refreshSandboxApprovals,
  releaseOverviewChanged,
} from "./cache";
import { LiveBuildCard } from "./LiveBuildCard";
import { ReleaseBuildDialog } from "./ReleaseBuildDialog";
import { ReleaseStatus } from "./ReleaseStatus";
import { RevertReleaseDialog } from "./RevertReleaseDialog";
import { showsAttempt } from "./sandboxCardText";
import { buildText, formatReleaseTime } from "./sandboxText";
import { useSandboxRelease } from "./useSandboxRelease";
import { useSandboxRevert } from "./useSandboxRevert";

type ReleaseChoice = SandboxApprovalsQuery["sandboxes"]["approvedBuilds"]["edges"][number]["node"];

type ReleasePreview = { approval: ReleaseChoice; liveBuild: SandboxBuildContentsFragment };

export function ApprovedBuilds() {
  const { data, failed, loading, loadMore, pageFailed, refresh } = useApprovalHistory();
  const [selected, setSelected] = useState<ReleasePreview | null>(null);
  const [revertTarget, setRevertTarget] = useState<SandboxBuildReleaseAttemptFragment | null>(null);
  const releaseTrigger = useRef<HTMLElement>(null);
  const revertTrigger = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const release = useSandboxRelease(data?.sandboxes.releaseAttempt, refresh);
  const revert = useSandboxRevert(data?.sandboxes.releaseAttempt, refresh);
  const activeRelease = data?.sandboxes.activeRelease;
  const approvals = data?.sandboxes.approvedBuilds;
  const liveBuild = data?.sandboxes.liveBuild;

  const hasStatus = Boolean(
    (release.attempt && showsAttempt(release.attempt, activeRelease)) ||
    release.checking ||
    release.statusMissing,
  );
  const runsLiveBuild = Boolean(activeRelease && liveBuild);
  if (!approvals?.edges.length && !hasStatus && !runsLiveBuild && !failed) return null;
  return (
    <section aria-labelledby="approved-builds-title" className="flex flex-col gap-3">
      <h3 ref={heading} id="approved-builds-title" tabIndex={-1} className="font-medium">
        {t("sandboxes.approval.history")}
      </h3>
      <ReleaseStatus
        release={release}
        revert={revert}
        liveBuild={liveBuild}
        activeRelease={activeRelease}
      />
      {failed && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("sandboxes.approval.loadFailed")}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void release.refresh().catch(() => undefined)}
          >
            {t("sandboxes.retry")}
          </Button>
        </div>
      )}
      {data?.sandboxes.releaseRefusal && approvals?.edges.length ? (
        <p className="text-sm text-muted-foreground">{data.sandboxes.releaseRefusal}</p>
      ) : null}
      {activeRelease && liveBuild && (
        <LiveBuildCard
          release={activeRelease}
          liveBuild={liveBuild}
          disabled={release.busy || Boolean(revert.reverting)}
          onRevert={(trigger) => {
            revertTrigger.current = trigger;
            revert.reset();
            setRevertTarget(activeRelease);
          }}
        />
      )}
      {approvals?.edges.map(({ node }) => {
        const label = buildText(node.build.release, node.build.packages);
        const available = !failed && node.canRelease && liveBuild;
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
                disabled={release.busy || Boolean(revert.reverting)}
                onClick={(event) => {
                  releaseTrigger.current = event.currentTarget;
                  release.reset();
                  setSelected({ approval: node, liveBuild: available });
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
      {selected && (
        <ReleaseBuildDialog
          approval={selected.approval}
          liveBuild={selected.liveBuild}
          returnFocus={releaseTrigger}
          pending={release.requestPending}
          error={release.refusal}
          onClose={() => {
            release.reset();
            setSelected(null);
          }}
          onConfirm={async () => {
            const accepted = await release.confirm({
              approvedBuildId: selected.approval.id,
              previousAttemptId: selected.approval.releaseAttempt?.id ?? null,
              build: buildText(selected.approval.build.release, selected.approval.build.packages),
              sandbox: selected.approval.sandboxName,
            });
            if (accepted) releaseTrigger.current = heading.current;
            return accepted;
          }}
        />
      )}
      {revertTarget && (
        <RevertReleaseDialog
          release={revertTarget}
          returnFocus={revertTrigger}
          pending={revert.pending}
          error={revert.error}
          onClose={() => {
            revert.reset();
            setRevertTarget(null);
          }}
          onConfirm={async (request) => {
            const accepted = await revert.confirm(request);
            if (accepted) revertTrigger.current = heading.current;
            return accepted;
          }}
        />
      )}
      {pageFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t("sandboxes.approval.pageFailed")}
        </p>
      )}
      {approvals?.pageInfo.hasNextPage && approvals.pageInfo.endCursor && (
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

function useApprovalHistory() {
  const { data, error, loading, refetch, fetchMore } = useQuery(SandboxApprovalsDocument, {
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });
  const loadingMore = useRef<Promise<unknown> | null>(null);
  const [failedCursor, setFailedCursor] = useState<string | null>(null);
  const after = data?.sandboxes.approvedBuilds.pageInfo.endCursor;
  const { refresh, refreshing, refreshFailed } = useApprovalRefresh(loadingMore, error && refetch);

  const loadMore = async () => {
    if (!data || !after || loading || loadingMore.current || refreshing.current) return;
    setFailedCursor(null);
    const request = fetchMore({
      variables: { after },
      updateQuery: (current, { fetchMoreResult }) =>
        appendSandboxApprovalPage(current, fetchMoreResult, after),
    });
    loadingMore.current = request;
    try {
      const { data: page } = await request;
      if (page && releaseOverviewChanged(data, page)) void refresh().catch(() => undefined);
    } catch {
      setFailedCursor(after);
    } finally {
      loadingMore.current = null;
    }
  };

  return {
    data,
    loading,
    failed: Boolean(error) || refreshFailed,
    loadMore,
    pageFailed: after != null && failedCursor === after,
    refresh,
  };
}

function useApprovalRefresh(
  loadingMore: { current: Promise<unknown> | null },
  recoverQuery: (() => Promise<unknown>) | undefined,
) {
  const cache = useCache();
  const [readPage] = useLazyQuery(SandboxApprovalsDocument, { fetchPolicy: "no-cache" });
  const refreshing = useRef<Promise<void> | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const refresh = () => {
    refreshing.current ??= (async () => {
      try {
        await loadingMore.current?.catch(() => undefined);
        if (recoverQuery) await recoverQuery();
        else
          await refreshSandboxApprovals(
            cache,
            async (variables) => (await readPage({ variables })).data,
          );
        setRefreshFailed(false);
      } catch (failure) {
        setRefreshFailed(true);
        throw failure;
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  };
  return { refresh, refreshing, refreshFailed };
}
