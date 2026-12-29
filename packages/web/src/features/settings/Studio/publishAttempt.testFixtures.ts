import type { StudioQuery } from "@/__generated__/graphql";

export type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

export const now = new Date(2026, 11, 10, 16, 34);

export function attempt(overrides: Partial<Attempt> = {}): Attempt {
  return {
    id: "attempt-1",
    module: "acme.expenses",
    moduleName: "Expenses",
    version: "0.1.2",
    note: null,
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
