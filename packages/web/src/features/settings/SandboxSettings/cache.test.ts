import { expect, it } from "vitest";

import { SandboxApprovalsDocument, StoredSandboxDocument } from "@/__generated__/graphql";
import { createApolloClient } from "@/apollo";

import {
  appendSandboxApprovalPage,
  refreshSandboxApprovals,
  rememberSandboxApproval,
} from "./cache";

const input = { sandboxId: "sandbox-1", runId: "run-1", buildDigest: "sha256:" + "1".repeat(64) };
const build = {
  __typename: "SandboxBuildContents" as const,
  release: "1.0",
  releaseIdentity: "sha256:" + "2".repeat(64),
  packages: [
    {
      __typename: "SandboxBuildPackage" as const,
      module: "acme.example",
      version: "0.1.0",
      digest: "sha256:" + "3".repeat(64),
    },
  ],
};
const approval = {
  __typename: "ApprovedSandboxBuild" as const,
  id: "00000000-0000-4000-8000-000000000001",
  sandboxName: "Example sandbox",
  approvedBy: "Owner",
  approvedByViewer: false,
  approvedAt: "2026-12-07T12:00:00.000Z",
  build,
};
const result = {
  ...approval,
  testedInRun: input.runId,
  buildDigest: input.buildDigest,
  canRelease: true,
  releaseAttempt: null,
};
const detail = { query: StoredSandboxDocument, variables: { id: input.sandboxId } };
const history = { query: SandboxApprovalsDocument };

it.each(["READY", "ENDED"] as const)("keeps %s approval in detail and history", (state) => {
  const releaseAttempt = {
    __typename: "SandboxBuildReleaseAttempt" as const,
    id: "00000000-0000-4000-8000-000000000003",
    phase: "RELEASE_REFUSED" as const,
  };
  const returned = { ...result, releaseAttempt };
  const cache = loadedCache(input.runId, input.buildDigest, state);
  const previous = cache.readQuery(history)!.sandboxes.approvedBuilds;
  rememberSandboxApproval(cache, input, returned);

  expect(cache.readQuery(detail)?.storedSandbox).toMatchObject({
    run: { id: input.runId, state },
    buildApproval: { approval: { id: approval.id } },
  });
  const updated = cache.readQuery(history)!.sandboxes.approvedBuilds;
  expect(updated.edges[0]?.node).toMatchObject({ ...approval, canRelease: true, releaseAttempt });
  expect(updated.edges.slice(1)).toEqual(previous.edges);
  expect(updated.pageInfo).toEqual(previous.pageInfo);

  rememberSandboxApproval(cache, input, returned);
  expect(cache.readQuery(history)!.sandboxes.approvedBuilds).toEqual(updated);
  expect(cache.readQuery(detail)?.storedSandbox?.buildApproval?.approval?.id).toBe(approval.id);
});

it.each([
  { change: "the overview replaces the run", runId: "run-2", digest: input.buildDigest },
  { change: "the review digest changes", runId: input.runId, digest: "sha256:" + "4".repeat(64) },
])("keeps a late approval in history only when $change", ({ runId, digest }) => {
  const cache = loadedCache(runId, digest);
  const before = cache.readQuery(detail);
  expect(before?.storedSandbox).toMatchObject({
    run: { id: runId },
    buildApproval: { runId: input.runId, buildDigest: digest, approval: null },
  });

  rememberSandboxApproval(cache, input, result);

  expect(cache.readQuery(detail)).toEqual(before);
  expect(cache.readQuery(history)?.sandboxes.approvedBuilds.edges[0]?.node.id).toBe(approval.id);
});

it("places delayed approvals in server order and leaves older pages for the server cursor", () => {
  const cache = loadedCache();
  const previous = cache.readQuery(history)!.sandboxes.approvedBuilds;
  const [first, ...tail] = previous.edges;
  // At equal times approval IDs sort descending, so this result belongs after the first edge.
  const delayed = { ...result, approvedAt: first!.node.approvedAt };
  rememberSandboxApproval(cache, input, delayed);
  const updated = cache.readQuery(history)!.sandboxes.approvedBuilds;
  expect(updated.edges.map(({ node }) => node.id)).toEqual([
    first!.node.id,
    delayed.id,
    ...tail.map(({ node }) => node.id),
  ]);
  const older = {
    ...result,
    testedInRun: "older-run",
    id: "00000000-0000-4000-8000-000000000002",
    approvedAt: "2025-01-01T00:00:00.000Z",
  };
  rememberSandboxApproval(cache, { ...input, runId: older.testedInRun }, older);
  expect(cache.readQuery(history)!.sandboxes.approvedBuilds).toEqual({
    ...updated,
    pageInfo: previous.pageInfo,
  });
});

it("updates release status and clears stale eligibility while retaining earlier approval history", () => {
  const { current, page, earlier } = approvalPages();
  const incoming = page.sandboxes.approvedBuilds;
  const merged = appendSandboxApprovalPage(current, page, "cursor-1");

  expect(merged).toEqual({
    sandboxes: {
      ...page.sandboxes,
      approvedBuilds: {
        ...incoming,
        edges: [{ node: { ...earlier, canRelease: false } }, ...incoming.edges],
      },
    },
  });
});

it("ignores an approvals page when its cursor no longer matches the loaded tail", () => {
  const { current, page } = approvalPages();
  expect(appendSandboxApprovalPage(current, page, "stale-cursor")).toEqual(current);
});

it("keeps all 22 approvals after a failed refresh and retries eligibility for the older refused release", async () => {
  const cache = loadedCache();
  rememberSandboxApproval(cache, input, result);
  const before = cache.readQuery(history)!;
  const connection = before.sandboxes.approvedBuilds;
  expect(connection.edges).toHaveLength(22);

  await expect(
    refreshSandboxApprovals(cache, () => Promise.reject(new Error("offline"))),
  ).rejects.toThrow("offline");
  expect(cache.readQuery(history)).toEqual(before);

  const tail = connection.edges[21]!;
  const refused = {
    ...tail,
    node: {
      ...tail.node,
      canRelease: true,
      releaseAttempt: {
        __typename: "SandboxBuildReleaseAttempt" as const,
        id: "older-release",
        phase: "RELEASE_REFUSED" as const,
      },
    },
  };
  const refreshed = {
    ...connection,
    edges: [...connection.edges.slice(0, 21), refused],
    pageInfo: { ...connection.pageInfo, hasNextPage: false },
  };
  await refreshSandboxApprovals(cache, (variables) => {
    expect(variables).toEqual({ first: 22, after: null });
    return Promise.resolve({ sandboxes: { ...before.sandboxes, approvedBuilds: refreshed } });
  });

  expect(cache.readQuery(history)?.sandboxes.approvedBuilds).toEqual(refreshed);
});

function approvalPages() {
  const earlier = {
    ...approval,
    canRelease: true,
    releaseAttempt: { id: "refused-release", phase: "RELEASE_REFUSED" as const },
  };
  const current = {
    sandboxes: {
      activeRelease: null,
      liveBuild: { ...build, packages: [] },
      releaseRefusal: null,
      releaseAttempt: null,
      approvedBuilds: {
        edges: [{ node: earlier }],
        pageInfo: { endCursor: "cursor-1", hasNextPage: true },
      },
    },
  };
  const older = { ...approval, id: "older-approval", approvedAt: "2026-12-01T12:00:00.000Z" };
  const pending = {
    id: "pending-release",
    phase: "RELEASE_REQUESTED" as const,
    requestedBy: "Owner",
    requestedAt: approval.approvedAt,
    releasedAt: null,
    refusal: null,
    failure: null,
    failedMigration: null,
    revert: null,
    approval: older,
  };
  const page = {
    sandboxes: {
      activeRelease: null,
      liveBuild: build,
      releaseRefusal: "This installation cannot release builds.",
      releaseAttempt: pending,
      approvedBuilds: {
        edges: [
          {
            node: {
              ...older,
              canRelease: false,
              releaseAttempt: { id: pending.id, phase: pending.phase },
            },
          },
        ],
        pageInfo: { endCursor: "cursor-2", hasNextPage: false },
      },
    },
  };
  return { current, page, earlier };
}

function loadedCache(
  runId = input.runId,
  buildDigest = input.buildDigest,
  state: "READY" | "ENDED" = "READY",
) {
  const cache = createApolloClient({ onUnauthenticated: () => {}, moduleCaches: [] }).cache;
  const sandbox = {
    __typename: "StoredSandbox",
    id: input.sandboxId,
    name: approval.sandboxName,
    slot: "AGENT" as const,
    startingData: "DEMO_DATA" as const,
    release: build.release,
    releaseIdentity: build.releaseIdentity,
    packages: build.packages,
    createdBy: "Owner",
    createdByAgent: true,
    lastUsedAt: approval.approvedAt,
    run: {
      __typename: "SandboxRun",
      id: runId,
      state,
      endReason: state === "ENDED" ? ("STOPPED_BY_PERSON" as const) : null,
    },
    buildApproval: {
      __typename: "SandboxBuildApproval",
      runId: input.runId,
      buildDigest,
      build,
      startedByAgent: true,
      refusal: null,
      approval: null,
    },
  };
  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if the detail query had returned.
  cache.writeQuery({ ...detail, data: { storedSandbox: sandbox } });

  // More than the 20 rows returned by the first page of SandboxApprovals.
  const edges = Array.from({ length: 21 }, (_, i) => ({
    __typename: "ApprovedSandboxBuildEdge",
    cursor: `cursor-${i}`,
    node: {
      ...approval,
      canRelease: false,
      releaseAttempt: null,
      id: `00000000-0000-4000-8000-${String(10 + i).padStart(12, "0")}`,
      approvedAt: new Date(Date.UTC(2026, 10, 30 - i)).toISOString(),
    },
  }));
  const sandboxes = {
    __typename: "SandboxesOverview",
    activeRelease: null,
    liveBuild: build,
    releaseRefusal: null,
    releaseAttempt: null,
    approvedBuilds: {
      __typename: "ApprovedSandboxBuildConnection",
      edges,
      pageInfo: { __typename: "PageInfo", endCursor: edges[20]!.cursor, hasNextPage: true },
    },
  };
  // eslint-disable-next-line no-restricted-properties -- Seed the already-loaded history pages.
  cache.writeQuery({ ...history, data: { sandboxes } });
  return cache;
}
