import { expect, it } from "vitest";

import { MigrationFailed } from "../../db";
import { releaseFailureOf } from "./releaseFailure";

it("names every migration the failing module journal had pending", () => {
  const error = new MigrationFailed(
    {
      journal: "__example_migrations",
      moduleId: "example",
      reason: "JOURNAL_APPLY_FAILED",
      sqlState: "23505",
      pendingTags: ["0002_requests_unique", "0003_request_notes"],
    },
    new Error('duplicate key value violates unique constraint "example_requests_unique"'),
  );

  expect(releaseFailureOf(error)).toEqual({
    failure: "MIGRATION_FAILED",
    failedMigration: {
      moduleId: "example",
      journal: "__example_migrations",
      migrations: ["0002_requests_unique", "0003_request_notes"],
      sqlState: "23505",
    },
  });
});

it("records a failure of core's journal without a module", () => {
  const error = new MigrationFailed({
    journal: "__drizzle_migrations",
    moduleId: undefined,
    reason: "KNOWN_MIGRATION_NOT_APPLIED",
    missingTag: "0051_people",
    pendingTags: ["0051_people"],
  });

  expect(releaseFailureOf(error)).toEqual({
    failure: "MIGRATION_FAILED",
    failedMigration: {
      moduleId: null,
      journal: "__drizzle_migrations",
      migrations: ["0051_people"],
      sqlState: null,
    },
  });
});

it("keeps at most twenty plain migration tags", () => {
  const tags = Array.from({ length: 25 }, (_, index) => `00${10 + index}_step`);
  const error = new MigrationFailed({
    journal: "__example_migrations",
    moduleId: "example",
    reason: "JOURNAL_APPLY_FAILED",
    pendingTags: ["drop table people; --", "x".repeat(129), ...tags],
  });

  expect(releaseFailureOf(error).failedMigration?.migrations).toEqual(tags.slice(0, 20));
});

it("records any other startup error as a start failure without detail", () => {
  expect(releaseFailureOf(new Error("password authentication failed for user"))).toEqual({
    failure: "START_FAILED",
    failedMigration: null,
  });
});
