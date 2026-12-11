import type { StartingData, StudioQuery } from "@/__generated__/graphql";

export type Overview = NonNullable<StudioQuery["sandboxes"]>;
export type Preview = NonNullable<Overview["preview"]>;

export const digest = "sha256:" + "a".repeat(64);

export function studioOverview(overrides: Partial<Overview> = {}): Overview {
  return {
    preview: null,
    lastPublishAttempt: null,
    publishAttempts: {
      edges: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    },
    activeRelease: null,
    releaseRefusal: null,
    ...overrides,
  };
}

export function preview(
  overrides: Partial<Preview> = {},
  data: StartingData = "DEMO_DATA",
): Preview {
  return {
    id: "preview",
    sandbox: {
      id: "preview",
      lastUsedAt: new Date(2026, 11, 10, 16, 2).toISOString(),
      startingData: data,
    },
    agentOfName: "Avery Stone",
    runId: "run",
    buildDigest: digest,
    module: "acme.expenses",
    version: "0.1.2",
    markedReady: true,
    startedByAgent: true,
    note: null,
    state: "PREVIEW_READY_TO_PUBLISH",
    readyAt: new Date(2026, 11, 10, 16, 20).toISOString(),
    ...overrides,
  };
}
