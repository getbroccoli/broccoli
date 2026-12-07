import { useQuery } from "@apollo/client/react";
import { useRef, useState } from "react";
import { Button } from "@broccoli/web-sdk/ui";

import { SandboxApprovalsDocument, type SandboxApprovalsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { buildText } from "./sandboxText";

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ApprovedBuilds() {
  const { data, error, loading, refetch, fetchMore } = useQuery(SandboxApprovalsDocument, {
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });
  const loadingMore = useRef(false);
  const [failedCursor, setFailedCursor] = useState<string | null>(null);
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

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-sm text-destructive">{t("sandboxes.approval.loadFailed")}</p>
        <Button type="button" variant="outline" onClick={() => void refetch().catch(() => {})}>
          {t("sandboxes.retry")}
        </Button>
      </div>
    );
  }
  if (!approvals?.edges.length) return null;
  return (
    <section aria-labelledby="approved-builds-title" className="flex flex-col gap-3">
      <h3 id="approved-builds-title" className="font-medium">
        {t("sandboxes.approval.history")}
      </h3>
      {approvals.edges.map(({ node }) => (
        <details key={node.id} className="rounded-xl border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium wrap-anywhere">
            {buildText(node.build.release, node.build.packages)}
          </summary>
          <p className="my-2 text-sm text-muted-foreground wrap-anywhere">
            {t("sandboxes.approval.approvedTested", {
              who: node.approvedBy,
              when: WHEN.format(new Date(node.approvedAt)),
              sandbox: node.sandboxName,
            })}
          </p>
          <BuildContents build={node.build} />
        </details>
      ))}
      {pageFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t("sandboxes.approval.pageFailed")}
        </p>
      )}
      {approvals.pageInfo.hasNextPage && after && (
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
