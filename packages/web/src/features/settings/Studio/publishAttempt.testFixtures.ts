import type { StartingData, StudioQuery } from "@/__generated__/graphql";

export type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

export const now = new Date(2026, 11, 10, 16, 34);

export function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: "attempt-1",
    module: "acme.expenses",
    version: "0.1.2",
    outcome: "PUBLISH_IN_PROGRESS",
    phase: "RELEASE_REQUESTED",
    refusal: null,
    failure: null,
    failedMigration: null,
    requestedBy: "Avery Stone",
    requestedByViewer: true,
    requestedAt: new Date(2026, 11, 10, 16, 31).toISOString(),
    releasedAt: null,
    revert: null,
    ...overrides,
  };
}

export function publishedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISHED",
    phase: "RELEASED",
    releasedAt: new Date(2026, 11, 10, 16, 33).toISOString(),
  });
}

export function failedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISH_FAILED_AND_PUT_BACK",
    phase: "RELEASE_FAILED",
    failure: "START_FAILED",
  });
}

export function refusedAttempt(): Attempt {
  return attempt({
    outcome: "PUBLISH_REFUSED_NOTHING_CHANGED",
    phase: "RELEASE_REFUSED",
    refusal: "BACKUP_SPACE",
  });
}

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
    note: null,
    state: "PREVIEW_READY_TO_PUBLISH",
    readyAt: new Date(2026, 11, 10, 16, 20).toISOString(),
    ...overrides,
  };
}
