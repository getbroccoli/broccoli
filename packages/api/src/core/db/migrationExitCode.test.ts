import { expect, it } from "vitest";
import { migrationExitCode } from ".";

it.each([
  ["APPLIED_MIGRATION_DIFFERS", 3],
  ["KNOWN_MIGRATION_NOT_APPLIED", 1],
  ["JOURNAL_APPLY_FAILED", 1],
] as const)("exits for %s with status %i", (reason, code) => {
  expect(migrationExitCode(reason)).toBe(code);
});
