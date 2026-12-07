import type { ApolloCache } from "@apollo/client";

import {
  SandboxApprovalsDocument,
  StoredSandboxDocument,
  type ApproveSandboxBuildMutation,
  type SandboxApprovalsQuery,
  type SandboxApprovalsQueryVariables,
  type SandboxBuildApproveInput,
} from "@/__generated__/graphql";

type Approval = NonNullable<
  ApproveSandboxBuildMutation["sandboxes"]["approveBuild"]["approvedSandboxBuild"]
>;

export function appendSandboxApprovalPage(
  current: SandboxApprovalsQuery,
  page: SandboxApprovalsQuery,
  after: string,
) {
  const tail = current?.sandboxes?.approvedBuilds;
  if (tail?.pageInfo?.endCursor !== after) return current;

  const incoming = page.sandboxes.approvedBuilds;
  const seen = new Set(tail.edges.map(({ node }) => node.id));
  const edges = releaseOverviewChanged(current, page)
    ? tail.edges.map((edge) => ({ ...edge, node: { ...edge.node, canRelease: false } }))
    : [...tail.edges];
  for (const edge of incoming.edges) {
    if (seen.has(edge.node.id)) continue;
    seen.add(edge.node.id);
    edges.push(edge);
  }
  return { sandboxes: { ...page.sandboxes, approvedBuilds: { ...incoming, edges } } };
}

export function releaseOverviewChanged(
  current: SandboxApprovalsQuery,
  page: SandboxApprovalsQuery,
) {
  const before = current.sandboxes;
  const after = page.sandboxes;
  return (
    before.releaseRefusal !== after.releaseRefusal ||
    before.releaseAttempt?.id !== after.releaseAttempt?.id ||
    before.releaseAttempt?.phase !== after.releaseAttempt?.phase ||
    before.liveBuild?.releaseIdentity !== after.liveBuild?.releaseIdentity ||
    before.liveBuild?.packages.length !== after.liveBuild?.packages.length ||
    Boolean(
      before.liveBuild?.packages.some(
        ({ digest }, index) => digest !== after.liveBuild?.packages[index]?.digest,
      ),
    )
  );
}

/** Refreshes the loaded prefix without changing the watched query's cache key. */
export async function refreshSandboxApprovals(
  cache: ApolloCache,
  readPage: (
    variables: SandboxApprovalsQueryVariables,
  ) => Promise<SandboxApprovalsQuery | undefined>,
) {
  const query = SandboxApprovalsDocument;
  const loaded = cache.readQuery({ query })?.sandboxes.approvedBuilds.edges.length ?? 0;
  const target = Math.max(20, loaded);
  const fetchPage = async (after: string | null, count: number) => {
    // The connection's per-request limit is 10,000 rows.
    const page = await readPage({ after, first: Math.min(count, 10_000) });
    if (!page) throw new Error("Approval history was not returned");
    return page;
  };
  let page = await fetchPage(null, target);
  while (page.sandboxes.approvedBuilds.edges.length < target) {
    const { edges, pageInfo } = page.sandboxes.approvedBuilds;
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) break;
    const next = await fetchPage(pageInfo.endCursor, target - edges.length);
    const extended = appendSandboxApprovalPage(page, next, pageInfo.endCursor);
    if (extended.sandboxes.approvedBuilds.edges.length === edges.length) break;
    page = extended;
  }
  cache.writeQuery({ query, data: page });
}

/** Records a successful approval without replacing a changed review or reloading history pages. */
export function rememberSandboxApproval(
  cache: ApolloCache,
  input: SandboxBuildApproveInput,
  approved: Approval,
) {
  const { sandboxId, runId, buildDigest } = input;
  if (approved.testedInRun !== runId || approved.buildDigest !== buildDigest) return;

  cache.updateQuery({ query: StoredSandboxDocument, variables: { id: sandboxId } }, (data) => {
    const sandbox = data?.storedSandbox;
    const review = sandbox?.buildApproval;
    if (
      sandbox?.run?.id !== runId ||
      review?.runId !== runId ||
      review.buildDigest !== buildDigest
    ) {
      return data;
    }
    return {
      storedSandbox: { ...sandbox, buildApproval: { ...review, approval: approved } },
    };
  });

  cache.updateQuery({ query: SandboxApprovalsDocument }, (data) => {
    if (!data) return data;
    const history = data.sandboxes.approvedBuilds;
    const { edges } = history;
    if (edges.some(({ node }) => node.id === approved.id)) return data;
    const after = edges.findIndex(
      ({ node }) =>
        node.approvedAt < approved.approvedAt ||
        (node.approvedAt === approved.approvedAt && node.id < approved.id),
    );
    // An older retry belongs to a later page if the server still has more rows.
    if (after === -1 && history.pageInfo.hasNextPage) return data;
    const at = after === -1 ? edges.length : after;
    const edge = {
      __typename: "ApprovedSandboxBuildEdge" as const,
      node: approved,
    };
    return {
      sandboxes: {
        ...data.sandboxes,
        approvedBuilds: {
          ...history,
          edges: [...edges.slice(0, at), edge, ...edges.slice(at)],
        },
      },
    };
  });
}
