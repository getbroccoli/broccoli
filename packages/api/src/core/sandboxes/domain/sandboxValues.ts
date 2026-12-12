/** The record type of a task about a sandbox: its record id is the sandbox's id. */
export const SANDBOX_REVIEW_RECORD_TYPE = "sandbox";

/** What a new sandbox's database starts with. */
export const STARTING_DATA = [
  "DEMO_DATA",
  "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
  "MASKED_SNAPSHOT",
  "FULL_SNAPSHOT",
] as const;
export type StartingData = (typeof STARTING_DATA)[number];

export const SUPPORTED_STARTING_DATA = [
  "DEMO_DATA",
  "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
  "FULL_SNAPSHOT",
] as const;
export type SupportedStartingData = (typeof SUPPORTED_STARTING_DATA)[number];

export function supportsStartingData(mode: StartingData): mode is SupportedStartingData {
  return SUPPORTED_STARTING_DATA.some((supported) => supported === mode);
}

/** An agent reads demo data, and a full snapshot: only the owner's agent starts one. */
export function agentMayRead(startingData: StartingData): boolean {
  return startingData === "DEMO_DATA" || startingData === "FULL_SNAPSHOT";
}

/** Uploaded packages may run on demo data and on a full snapshot. */
export function supportsSandboxPackages(
  startingData: StartingData,
  packages: readonly string[],
): boolean {
  return packages.length === 0 || agentMayRead(startingData);
}

/**
 * How a run's database starts: rebuilt from its starting data, kept from the previous version of
 * the preview, or rebuilt because a migration the kept database had applied changed.
 */
export const SANDBOX_STARTING_DATABASES = [
  "FRESH_DATABASE",
  "KEPT_DATABASE",
  "FRESH_DATABASE_AFTER_CHANGED_MIGRATION",
] as const;
export type SandboxStartingDatabase = (typeof SANDBOX_STARTING_DATABASES)[number];

/** A run's life: live prepares its database, hands it to the runner, the child serves it, then it ends. */
export const SANDBOX_RUN_STATES = ["PREPARING", "RELEASING", "READY", "ENDED", "FAILED"] as const;
export type SandboxRunState = (typeof SANDBOX_RUN_STATES)[number];

export const SANDBOX_END_REASONS = [
  "STOPPED_BY_PERSON",
  "IDLE",
  "RESET",
  "SLOT_TAKEN",
  "FAILED",
  "LIVE_REVERTED",
] as const;
export type SandboxEndReason = (typeof SANDBOX_END_REASONS)[number];

/** Why a runner reports its child failed: differing migrations, or any other start failure. */
export const SANDBOX_RUN_FAILURES = ["APPLIED_MIGRATION_DIFFERS", "START_FAILED"] as const;
export type SandboxRunFailure = (typeof SANDBOX_RUN_FAILURES)[number];

export class SandboxMigrationProofFailed extends Error {
  constructor(readonly failure: SandboxRunFailure) {
    super("Sandbox migration proof failed");
  }
}

export class SandboxRunnerImageMismatch extends Error {}

/** What a sandbox runs, with the packaged release identity absent on legacy builds. */
export interface SandboxBuild {
  release: string;
  releaseIdentity?: string;
  packages: readonly string[];
}

/**
 * The most a sandbox database may hold, and the free room on the sandbox server a new one needs:
 * a run above it ends, and a sandbox above it doesn't start again.
 */
/** Few connections per sandbox role: one child and its job runner need only a handful. */
export const SANDBOX_ROLE_CONNECTION_LIMIT = 10;

export const SANDBOX_DATABASE_SIZE_LIMIT = 1024 ** 3;
