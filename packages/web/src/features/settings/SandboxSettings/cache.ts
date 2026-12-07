import type { ApolloCache } from "@apollo/client";

import {
  SandboxApprovalsDocument,
  StoredSandboxDocument,
  type ApprovedSandboxBuildFragment,
  type SandboxBuildApproveInput,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";

type Approval = ApprovedSandboxBuildFragment & { testedInRun: string; buildDigest: string };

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
      node: { ...approved, canRelease: false, releaseAttempt: null },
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

/** Records the confirmed response to a release request on the current approvals page. */
export function rememberSandboxRelease(
  cache: ApolloCache,
  attempt: SandboxBuildReleaseAttemptFragment,
) {
  cache.updateQuery({ query: SandboxApprovalsDocument }, (data) => {
    if (!data) return data;
    const previous = data.sandboxes.releaseAttempt;
    if (previous && previous.requestedAt > attempt.requestedAt) return data;
    return { sandboxes: { ...data.sandboxes, releaseAttempt: attempt } };
  });
}
